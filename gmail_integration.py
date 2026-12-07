"""
Gmail smart-notification engine for Ayron.

- Reads recent inbox mail via the Gmail API (read-only scope) using the same
  persistent Google OAuth tokens as Google Calendar.
- Classifies mail with Gemini (structured output), with a keyword heuristic
  fallback, into: interview, deadline, urgent, reply_needed, meeting.
- Persists insights per user (Firestore `gmailInsights/{uid}` + local JSON) so
  mail is analysed once, dismissed items stay dismissed and calendar-added items
  are remembered.
"""

from __future__ import annotations

import base64
from email.message import EmailMessage
import json
import logging
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parseaddr, parsedate_to_datetime
from pathlib import Path
from threading import Lock
from typing import Any, Callable, Dict, List, Literal, Optional

import requests
from pydantic import BaseModel, Field

from smart_scheduler import build_tz, invoke_gemini_structured, parse_iso_to_tz

logger = logging.getLogger(__name__)

GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me"
COLLECTION = "gmailInsights"
MAX_INSIGHTS = 60
LOCAL_FILE = (
    Path("/tmp/.gmail_state.local.json")
    if os.getenv("VERCEL")
    else Path(__file__).parent / ".gmail_state.local.json"
)
_lock = Lock()

EVENT_CATEGORIES = ("interview", "meeting", "deadline")


class EmailInsightItem(BaseModel):
    message_id: str
    important: bool = Field(description="True only if the email genuinely needs the user's attention.")
    category: Literal["interview", "deadline", "urgent", "reply_needed", "meeting", "other"]
    summary: str = Field(description="One short sentence on what the email wants from the user.")
    reason: str = Field(description="Very short reason it matters, e.g. 'Interview on Mon 10 AM'.")
    needs_reply: bool
    priority: Literal["critical", "high", "medium", "low"]
    event_title: Optional[str] = None
    event_start_iso: Optional[str] = Field(
        default=None,
        description="ISO-8601 start in user's timezone for an interview/meeting/deadline mentioned in the email, else null.",
    )
    event_end_iso: Optional[str] = None


class EmailInsightBatch(BaseModel):
    items: List[EmailInsightItem]


# ----------------------------------------------------------------------------
# State persistence
# ----------------------------------------------------------------------------

def _default_state() -> Dict[str, Any]:
    return {"insights": {}, "dismissed": [], "added": {}, "lastScanAt": 0}


def _read_local() -> Dict[str, Any]:
    with _lock:
        try:
            if LOCAL_FILE.exists():
                data = json.loads(LOCAL_FILE.read_text(encoding="utf-8"))
                return data if isinstance(data, dict) else {}
        except Exception:
            pass
    return {}


def _write_local(data: Dict[str, Any]) -> None:
    with _lock:
        try:
            LOCAL_FILE.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        except Exception:
            logger.debug("Gmail local cache write skipped.")


def load_state(uid: str, firestore_getter: Optional[Callable] = None) -> Dict[str, Any]:
    state = None
    if firestore_getter:
        try:
            snap = firestore_getter().collection(COLLECTION).document(uid).get()
            if snap.exists:
                state = snap.to_dict()
        except Exception:
            pass
    if state is None:
        state = _read_local().get(uid)
    base = _default_state()
    if isinstance(state, dict):
        base.update({k: state[k] for k in base if k in state})
    return base


def save_state(uid: str, state: Dict[str, Any], firestore_getter: Optional[Callable] = None) -> None:
    insights = state.get("insights") or {}
    if len(insights) > MAX_INSIGHTS:
        keep = sorted(insights.values(), key=lambda i: i.get("receivedMs", 0), reverse=True)[:MAX_INSIGHTS]
        state["insights"] = {i["id"]: i for i in keep}
    local = _read_local()
    local[uid] = state
    _write_local(local)
    if firestore_getter:
        try:
            firestore_getter().collection(COLLECTION).document(uid).set(state)
        except Exception:
            logger.debug("Firestore Gmail state write unavailable.")


def clear_state(uid: str, firestore_getter: Optional[Callable] = None) -> None:
    local = _read_local()
    if uid in local:
        local.pop(uid)
        _write_local(local)
    if firestore_getter:
        try:
            firestore_getter().collection(COLLECTION).document(uid).delete()
        except Exception:
            pass


# ----------------------------------------------------------------------------
# Gmail API
# ----------------------------------------------------------------------------

def gmail_profile(access_token: str) -> Dict[str, Any]:
    resp = requests.get(f"{GMAIL_API}/profile", headers={"Authorization": f"Bearer {access_token}"}, timeout=10)
    if resp.status_code in (401, 403):
        raise PermissionError("Gmail access not granted. Reconnect Google to allow Gmail.")
    resp.raise_for_status()
    return resp.json()


def _decode_body(payload: Dict[str, Any]) -> str:
    def walk(part: Dict[str, Any]) -> str:
        mime = part.get("mimeType", "")
        data = (part.get("body") or {}).get("data")
        if mime == "text/plain" and data:
            return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)).decode("utf-8", "ignore")
        for sub in part.get("parts") or []:
            text = walk(sub)
            if text:
                return text
        if mime == "text/html" and data:
            html = base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)).decode("utf-8", "ignore")
            return re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style).*?</\1>", " ", html))
        return ""

    return re.sub(r"\s+", " ", walk(payload)).strip()


def fetch_recent_emails(access_token: str, days: int = 3, max_results: int = 25) -> List[Dict[str, Any]]:
    headers = {"Authorization": f"Bearer {access_token}"}
    resp = requests.get(
        f"{GMAIL_API}/messages",
        headers=headers,
        params={
            "q": f"newer_than:{max(1, min(14, days))}d -in:spam -in:trash -in:sent -in:drafts -category:promotions -category:social",
            "maxResults": max_results,
        },
        timeout=15,
    )
    if resp.status_code in (401, 403):
        raise PermissionError("Gmail access not granted. Reconnect Google to allow Gmail.")
    resp.raise_for_status()
    ids = [m["id"] for m in resp.json().get("messages", [])]

    def get_one(mid: str) -> Optional[Dict[str, Any]]:
        try:
            r = requests.get(f"{GMAIL_API}/messages/{mid}", headers=headers, params={"format": "full"}, timeout=15)
            r.raise_for_status()
            m = r.json()
            hdr = {h["name"].lower(): h["value"] for h in (m.get("payload") or {}).get("headers", [])}
            name, addr = parseaddr(hdr.get("from", ""))
            try:
                received = parsedate_to_datetime(hdr.get("date", "")).astimezone(timezone.utc)
            except Exception:
                received = datetime.fromtimestamp(int(m.get("internalDate", 0)) / 1000, tz=timezone.utc)
            body = _decode_body(m.get("payload") or {}) or m.get("snippet", "")
            return {
                "id": mid,
                "threadId": m.get("threadId"),
                "messageIdHeader": hdr.get("message-id", ""),
                "subject": hdr.get("subject", "(no subject)")[:200],
                "from": name or addr,
                "fromEmail": addr,
                "body": body[:1500],
                "receivedMs": int(received.timestamp() * 1000),
                "unread": "UNREAD" in (m.get("labelIds") or []),
            }
        except requests.RequestException:
            return None

    with ThreadPoolExecutor(max_workers=8) as pool:
        return [e for e in pool.map(get_one, ids) if e]


# ----------------------------------------------------------------------------
# Classification
# ----------------------------------------------------------------------------

HEURISTICS = [
    ("interview", re.compile(r"\b(interview|shortlisted|screening call|online assessment|coding test|hiring team|recruiter)\b", re.I), "high"),
    ("deadline", re.compile(r"\b(deadline|due (?:on|by|date|today|tomorrow)|last date|submit by|expires?|closing (?:on|soon))\b", re.I), "high"),
    ("urgent", re.compile(r"\b(urgent|asap|immediately|action required|time[- ]sensitive|final reminder)\b", re.I), "critical"),
    ("meeting", re.compile(r"\b(meeting|zoom|google meet|calendar invitation|invited you|rsvp)\b", re.I), "medium"),
    ("reply_needed", re.compile(r"\b(please reply|let me know|awaiting your (?:reply|response)|can you confirm|could you (?:please )?(?:send|share|confirm)|get back to me)\b", re.I), "medium"),
]


def heuristic_insight(mail: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    text = f"{mail['subject']} {mail['body']}"
    if re.search(r"no[-_]?reply|donotreply", mail.get("fromEmail", ""), re.I) and not re.search(
        r"interview|deadline|urgent|action required", text, re.I
    ):
        return None
    for category, rx, priority in HEURISTICS:
        if rx.search(text):
            return {
                "category": category,
                "priority": priority,
                "summary": mail["body"][:140] or mail["subject"],
                "reason": {"interview": "Interview-related email", "deadline": "Mentions a deadline",
                           "urgent": "Marked urgent", "meeting": "Meeting invitation",
                           "reply_needed": "Waiting for your reply"}[category],
                "needsReply": category in ("reply_needed", "interview"),
                "eventTitle": mail["subject"] if category in EVENT_CATEGORIES else None,
                "eventStartIso": None,
                "eventEndIso": None,
            }
    return None


def classify_emails(
    mails: List[Dict[str, Any]],
    *,
    gemini_key: Optional[str],
    utc_offset_minutes: int,
    timezone_name: str,
    model: Optional[str] = None,
) -> Dict[str, Dict[str, Any]]:
    """Returns {message_id: insight_fields} for important emails only."""
    results: Dict[str, Dict[str, Any]] = {}
    if not mails:
        return results

    if gemini_key:
        tz = build_tz(utc_offset_minutes)
        now = datetime.now(tz)
        digest = "\n\n".join(
            f"[{m['id']}] From: {m['from']} <{m['fromEmail']}>\nSubject: {m['subject']}\nBody: {m['body'][:700]}"
            for m in mails[:20]
        )
        system = (
            "You triage a user's inbox. Mark `important` ONLY for emails that need attention: interview "
            "invitations/scheduling, deadlines, urgent messages, meeting invites, or emails that clearly require "
            "a personal reply. Newsletters, receipts, OTPs, promotions and automated notices are NOT important. "
            "If an email states a concrete date/time for an interview, meeting or deadline, fill event_title, "
            "event_start_iso and event_end_iso (ISO-8601 in the user's timezone). For interviews/meetings with no end "
            "use 1 hour; for deadlines set start 1 hour before the due time (date-only: 09:00-09:30). Never invent "
            f"dates. Current time: {now.isoformat()} ({timezone_name}, {now.strftime('%A')}). "
            "Return one item per email using its message_id."
        )
        try:
            batch, _ = invoke_gemini_structured(
                api_key=gemini_key,
                system_instruction=system,
                user_prompt=digest,
                schema_model=EmailInsightBatch,
                preferred_model=model,
            )
            for it in batch.items:
                if not it.important or it.category == "other":
                    continue
                start = parse_iso_to_tz(it.event_start_iso, tz) if it.event_start_iso else None
                end = parse_iso_to_tz(it.event_end_iso, tz) if it.event_end_iso else None
                if start and (not end or end <= start):
                    end = start + timedelta(hours=1)
                results[it.message_id] = {
                    "category": it.category,
                    "priority": it.priority,
                    "summary": it.summary,
                    "reason": it.reason,
                    "needsReply": it.needs_reply,
                    "eventTitle": it.event_title if start else None,
                    "eventStartIso": start.isoformat() if start else None,
                    "eventEndIso": end.isoformat() if end else None,
                }
            return results
        except Exception as exc:
            logger.warning("Gemini email triage failed (%s); using keyword fallback.", exc)

    for m in mails:
        h = heuristic_insight(m)
        if h:
            results[m["id"]] = h
    return results


# ----------------------------------------------------------------------------
# Scan orchestration
# ----------------------------------------------------------------------------

def scan_inbox(
    uid: str,
    access_token: str,
    *,
    gemini_key: Optional[str],
    utc_offset_minutes: int,
    timezone_name: str,
    days: int = 3,
    model: Optional[str] = None,
    firestore_getter: Optional[Callable] = None,
) -> Dict[str, Any]:
    state = load_state(uid, firestore_getter)
    mails = fetch_recent_emails(access_token, days=days)
    fresh = [m for m in mails if m["id"] not in state["insights"]]
    new_ids: List[str] = []

    if fresh:
        found = classify_emails(
            fresh,
            gemini_key=gemini_key,
            utc_offset_minutes=utc_offset_minutes,
            timezone_name=timezone_name,
            model=model,
        )
        for m in fresh:
            info = found.get(m["id"])
            # Cache non-important mail too (as a stub) so it is never re-analysed.
            state["insights"][m["id"]] = {
                "id": m["id"],
                "threadId": m.get("threadId"),
                "messageIdHeader": m.get("messageIdHeader", ""),
                "important": bool(info),
                "subject": m["subject"],
                "from": m["from"],
                "fromEmail": m["fromEmail"],
                "bodyPreview": m["body"][:800] if info else "",
                "receivedMs": m["receivedMs"],
                "unread": m["unread"],
                "gmailUrl": f"https://mail.google.com/mail/u/0/#all/{m.get('threadId') or m['id']}",
                **(info or {}),
            }
            if info:
                new_ids.append(m["id"])

    state["lastScanAt"] = int(datetime.now(timezone.utc).timestamp() * 1000)
    save_state(uid, state, firestore_getter)
    return {"state": state, "newIds": new_ids}


def public_notifications(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    dismissed = set(state.get("dismissed") or [])
    added = state.get("added") or {}
    out = []
    for item in (state.get("insights") or {}).values():
        if not item.get("important") or item["id"] in dismissed:
            continue
        out.append({**item, "calendarLink": added.get(item["id"]), "addedToCalendar": item["id"] in added})
    out.sort(key=lambda i: i.get("receivedMs", 0), reverse=True)
    return out


def build_calendar_event(
    item: Dict[str, Any],
    *,
    start_iso: Optional[str] = None,
    end_iso: Optional[str] = None,
    title: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    start = start_iso or item.get("eventStartIso")
    if not start:
        return None
    end = end_iso or item.get("eventEndIso")
    if not end:
        try:
            end = (datetime.fromisoformat(start) + timedelta(hours=1)).isoformat()
        except ValueError:
            return None
    category = item.get("category", "other")
    return {
        "blockId": f"mail-{item['id']}",
        "taskId": f"mail-{item['id']}",
        "title": (title or item.get("eventTitle") or item.get("subject") or "Email event")[:160],
        "description": f"From email: {item.get('subject', '')}\nSender: {item.get('from', '')}\n{item.get('summary', '')}\n{item.get('gmailUrl', '')}",
        "startIso": start,
        "endIso": end,
        "reminderMinutes": 30 if category in ("interview", "deadline") else 10,
        "priority": item.get("priority", "high"),
        "reasoning": f"Added from Gmail ({category})",
    }


def mark_added(uid: str, message_id: str, link: str, firestore_getter: Optional[Callable] = None) -> None:
    state = load_state(uid, firestore_getter)
    state.setdefault("added", {})[message_id] = link or "added"
    save_state(uid, state, firestore_getter)


def dismiss(uid: str, message_id: str, firestore_getter: Optional[Callable] = None) -> None:
    state = load_state(uid, firestore_getter)
    if message_id not in state["dismissed"]:
        state["dismissed"].append(message_id)
    save_state(uid, state, firestore_getter)


def generate_reply_draft(
    item: Dict[str, Any],
    *,
    instructions: str = "",
    gemini_key: Optional[str] = None,
    fallback_llm: Optional[Callable[[str, str], str]] = None,
    model: Optional[str] = None,
) -> str:
    """Generates a concise, polite reply draft for an important email."""
    system = (
        "You draft clear, polite, concise email replies on behalf of the user. "
        "Return ONLY the email body text (no subject line, no markdown fences, no commentary). "
        "Keep it natural, professional, and ready to send."
    )
    user_prompt = (
        f"From: {item.get('from', '')} <{item.get('fromEmail', '')}>\n"
        f"Subject: {item.get('subject', '')}\n"
        f"Summary: {item.get('summary', '')}\n"
        f"Email excerpt:\n{item.get('bodyPreview') or item.get('summary') or ''}\n\n"
        f"User instructions: {instructions.strip() or 'Write a helpful, polite reply addressing the email.'}"
    )

    if gemini_key:
        try:
            from google import genai
            from smart_scheduler import get_gemini_model_candidates

            client = genai.Client(api_key=gemini_key, http_options={"retry_options": {"attempts": 1}})
            for m_name in get_gemini_model_candidates(model):
                try:
                    interaction = client.interactions.create(
                        model=m_name,
                        system_instruction=system,
                        input=user_prompt,
                        store=False,
                        timeout=30.0,
                    )
                    text = (interaction.output_text or "").strip()
                    if text:
                        return text
                except Exception:
                    continue
        except Exception as exc:
            logger.warning("Gemini reply draft failed (%s); trying fallback.", exc)

    if fallback_llm:
        try:
            text = (fallback_llm(system, user_prompt) or "").strip()
            if text:
                return text
        except Exception as exc:
            logger.warning("Fallback reply draft failed: %s", exc)

    sender_name = (item.get("from") or "there").split()[0]
    return f"Hi {sender_name},\n\nThank you for your email regarding \"{item.get('subject', '')}\". I have received it and will follow up shortly.\n\nBest regards"


def create_gmail_draft(
    access_token: str,
    *,
    to_email: str,
    subject: str,
    body_text: str,
    thread_id: Optional[str] = None,
    in_reply_to: Optional[str] = None,
) -> Dict[str, Any]:
    """Creates a draft reply directly in the user's Gmail Drafts folder."""
    if not to_email:
        raise ValueError("Recipient email address is missing.")
    msg = EmailMessage()
    msg["To"] = to_email
    reply_subject = subject if subject.lower().startswith("re:") else f"Re: {subject}"
    msg["Subject"] = reply_subject
    if in_reply_to:
        msg["In-Reply-To"] = in_reply_to
        msg["References"] = in_reply_to
    msg.set_content(body_text)

    raw_b64 = base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii").rstrip("=")
    payload: Dict[str, Any] = {"message": {"raw": raw_b64}}
    if thread_id:
        payload["message"]["threadId"] = thread_id

    resp = requests.post(
        f"{GMAIL_API}/drafts",
        headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"},
        json=payload,
        timeout=15,
    )
    if resp.status_code in (401, 403):
        raise PermissionError("Gmail compose permission required. Reconnect Google to save drafts to Gmail.")
    resp.raise_for_status()
    created = resp.json()
    return {
        "draftId": created.get("id"),
        "threadId": thread_id,
        "gmailDraftUrl": f"https://mail.google.com/mail/u/0/#drafts/{thread_id}" if thread_id else "https://mail.google.com/mail/u/0/#drafts",
    }


def summarize_markdown(items: List[Dict[str, Any]], added_count: int = 0) -> str:
    if not items:
        return "No important emails need your attention right now."
    lines = [f"**{len(items)} important email(s)**" + (f" · {added_count} added to Google Calendar" if added_count else "")]
    for i in items[:8]:
        tag = i.get("category", "").replace("_", " ").title()
        lines.append(f"- **{tag}** — {i.get('subject', '')} ({i.get('from', '')}): {i.get('reason', '')}")
    return "\n".join(lines)
