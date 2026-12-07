"""
Full-Control Gmail API v1 + Human-in-the-Loop Send Approval + Automatic Email-to-Calendar Engine.

Capabilities:
1. Read & search recent Gmail messages/threads with concurrent metadata/body hydration.
2. Full mailbox control: mark read/unread, star/unstar, archive/unarchive, trash/untrash,
   batch modify labels, and create Gmail drafts.
3. Strict Human-in-the-Loop Send Gate: AI never transmits an email without explicit user
   approval (`approved_by_user=True`). All AI-drafted direct emails and replies are returned
   as editable Pending Approval Cards first.
4. Automatic Email -> Google Calendar extraction: detects meetings, classes, quizzes, exams,
   interviews, travel, and deadlines inside emails and adds them automatically to Google Calendar.
"""

from __future__ import annotations

import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import parseaddr
import hashlib
import hmac
import html
import json
import logging
import os
import re
from typing import Any, Dict, List, Literal, Optional, Tuple
import uuid

import requests
from pydantic import BaseModel, Field

from smart_scheduler import (
    HomeCalendarEventItemSchema,
    build_tz,
    invoke_gemini_structured,
    normalize_home_fixed_events,
)

logger = logging.getLogger(__name__)

GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"

GMAIL_OAUTH_SCOPES = [
    "https://www.googleapis.com/auth/gmail.modify",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.compose",
]


# ============================================================================
# PYDANTIC SCHEMAS FOR GEMINI GMAIL + CALENDAR ORCHESTRATION
# ============================================================================

class PendingEmailProposalSchema(BaseModel):
    to: str = Field(description="Recipient email address(es), comma-separated if multiple.")
    cc: Optional[str] = Field(default=None, description="Optional CC email address(es), else null.")
    subject: str = Field(description="Clear email subject line (use 'Re: <original subject>' when replying).")
    body: str = Field(description="Complete, well-formatted plain-text email body ready for user review and approval.")
    reply_to_message_id: Optional[str] = Field(
        default=None,
        description="Exact Gmail message `id` from Recent Emails if this is a reply to an existing email, else null."
    )
    thread_id: Optional[str] = Field(
        default=None,
        description="Exact Gmail `threadId` from Recent Emails if replying to an existing thread, else null."
    )
    reason: str = Field(description="1-sentence note explaining what this draft email does.")


class EmailMailboxMutationSchema(BaseModel):
    message_id: str = Field(description="Exact Gmail message `id` from the provided Recent Emails list.")
    subject_preview: str = Field(description="Short subject of the email being acted on.")
    action: Literal[
        "mark_read",
        "mark_unread",
        "star",
        "unstar",
        "archive",
        "move_to_inbox",
        "trash",
        "untrash",
        "mark_important",
    ] = Field(description="Mailbox action to execute immediately on this message.")


class GmailWorkspaceAgentPlanSchema(BaseModel):
    intent: Literal[
        "read_and_summarize",
        "compose_or_reply_with_approval",
        "extract_events_to_calendar",
        "organize_mailbox",
        "combined_actions",
    ] = Field(description="Primary Gmail workflow category.")
    search_query_override: Optional[str] = Field(
        default=None,
        description="Optional Gmail search query if a narrower search is needed, else null."
    )
    assistant_reply: str = Field(
        description=(
            "Clear, helpful Markdown response summarizing findings or actions. "
            "IMPORTANT: When proposing an email/reply to send, clearly state that it is ready below for the user's approval before sending."
        )
    )
    email_proposals_requiring_approval: List[PendingEmailProposalSchema] = Field(
        description="All direct emails or replies to send — these will ALWAYS wait for the user's explicit Approve & Send click."
    )
    mailbox_mutations: List[EmailMailboxMutationSchema] = Field(
        description="Requested inbox actions (star, archive, mark read/unread, trash) on specific recent email IDs."
    )
    calendar_events_from_emails: List[HomeCalendarEventItemSchema] = Field(
        description="Meetings, quizzes, exams, deadlines, appointments, or flights extracted from emails (or prompt) to add automatically to Google Calendar."
    )


# ============================================================================
# MIME DECODING & HTML-TO-TEXT HELPERS
# ============================================================================

def _b64url_decode(data: str) -> bytes:
    padded = data + "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


def _html_to_clean_text(raw_html: str) -> str:
    cleaned = re.sub(r"(?is)<(script|style|head|noscript).*?>.*?</\1>", " ", raw_html)
    cleaned = re.sub(r"(?i)<br\s*/?>", "\n", cleaned)
    cleaned = re.sub(r"(?i)</(p|div|tr|li|h[1-6]|blockquote)>", "\n", cleaned)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in cleaned.splitlines()]
    compact = "\n".join(ln for ln in lines if ln)
    return compact[:8000]


def _extract_mime_body_and_attachments(payload: Dict[str, Any]) -> Tuple[str, List[Dict[str, Any]]]:
    plain_parts: List[str] = []
    html_parts: List[str] = []
    attachments: List[Dict[str, Any]] = []

    def walk(part: Dict[str, Any]) -> None:
        mime_type = str(part.get("mimeType") or "").lower()
        filename = str(part.get("filename") or "").strip()
        body = part.get("body") or {}
        data = body.get("data")

        if filename and body.get("attachmentId"):
            attachments.append({
                "filename": filename,
                "mimeType": mime_type,
                "size": int(body.get("size") or 0),
                "attachmentId": body.get("attachmentId"),
            })

        if data and isinstance(data, str):
            try:
                decoded = _b64url_decode(data).decode("utf-8", errors="replace")
                if mime_type == "text/plain":
                    plain_parts.append(decoded)
                elif mime_type == "text/html":
                    html_parts.append(decoded)
            except Exception:
                pass

        for sub in part.get("parts") or []:
            if isinstance(sub, dict):
                walk(sub)

    walk(payload)
    if plain_parts:
        text = "\n\n".join(p.strip() for p in plain_parts if p.strip())[:8000]
    elif html_parts:
        text = _html_to_clean_text("\n".join(html_parts))
    else:
        text = ""
    return text, attachments


def _parse_gmail_message_json(msg: Dict[str, Any], include_full_body: bool = True) -> Dict[str, Any]:
    payload = msg.get("payload") or {}
    headers_list = payload.get("headers") or []
    headers_map: Dict[str, str] = {}
    for h in headers_list:
        name = str(h.get("name") or "").lower()
        if name and name not in headers_map:
            headers_map[name] = str(h.get("value") or "")

    from_raw = headers_map.get("from", "")
    from_name, from_email = parseaddr(from_raw)
    label_ids = list(msg.get("labelIds") or [])
    snippet = html.unescape(str(msg.get("snippet") or "")).strip()

    body_text = snippet
    attachments: List[Dict[str, Any]] = []
    if include_full_body and payload:
        extracted_text, attachments = _extract_mime_body_and_attachments(payload)
        if extracted_text:
            body_text = extracted_text

    internal_ms = int(msg.get("internalDate") or 0)
    iso_date = (
        datetime.fromtimestamp(internal_ms / 1000.0, tz=timezone.utc).isoformat()
        if internal_ms > 0
        else headers_map.get("date", "")
    )

    return {
        "id": msg.get("id"),
        "threadId": msg.get("threadId"),
        "subject": headers_map.get("subject") or "(No Subject)",
        "from": from_raw,
        "fromName": from_name or from_email or from_raw,
        "fromEmail": from_email or from_raw,
        "to": headers_map.get("to", ""),
        "cc": headers_map.get("cc", ""),
        "replyTo": headers_map.get("reply-to") or from_email or from_raw,
        "dateHeader": headers_map.get("date", ""),
        "dateIso": iso_date,
        "rfcMessageId": headers_map.get("message-id", ""),
        "references": headers_map.get("references", ""),
        "snippet": snippet,
        "body": body_text,
        "attachments": attachments,
        "labelIds": label_ids,
        "isUnread": "UNREAD" in label_ids,
        "isStarred": "STARRED" in label_ids,
        "inInbox": "INBOX" in label_ids,
        "isImportant": "IMPORTANT" in label_ids,
        "isDraft": "DRAFT" in label_ids,
        "isSent": "SENT" in label_ids,
    }


# ============================================================================
# GMAIL API V1 OPERATIONS
# ============================================================================

def _check_gmail_response(resp: requests.Response) -> None:
    if resp.status_code == 401:
        raise PermissionError("Google session expired. Click 'Connect Gmail' to sign in again.")
    if resp.status_code == 403:
        detail = ""
        try:
            detail = resp.json().get("error", {}).get("message", "")
        except Exception:
            pass
        raise PermissionError(
            f"Gmail permission is required. Click 'Connect Gmail' and allow Gmail access in the Google popup. {detail}".strip()
        )
    resp.raise_for_status()


def get_gmail_profile(*, access_token: str) -> Dict[str, Any]:
    resp = requests.get(
        f"{GMAIL_API_BASE}/profile",
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10,
    )
    _check_gmail_response(resp)
    data = resp.json()
    return {
        "emailAddress": data.get("emailAddress"),
        "messagesTotal": data.get("messagesTotal", 0),
        "threadsTotal": data.get("threadsTotal", 0),
    }


def list_recent_gmail_messages(
    *,
    access_token: str,
    query: str = "",
    label_ids: Optional[List[str]] = None,
    max_results: int = 12,
    include_full_body: bool = True,
) -> List[Dict[str, Any]]:
    headers = {"Authorization": f"Bearer {access_token}"}
    params: Dict[str, Any] = {
        "maxResults": max(1, min(30, int(max_results))),
    }
    if query and query.strip():
        params["q"] = query.strip()
    elif label_ids:
        params["labelIds"] = label_ids
    else:
        params["labelIds"] = ["INBOX"]

    list_resp = requests.get(
        f"{GMAIL_API_BASE}/messages",
        headers=headers,
        params=params,
        timeout=12,
    )
    _check_gmail_response(list_resp)
    stubs = list_resp.json().get("messages") or []
    if not stubs:
        return []

    fmt = "full" if include_full_body else "metadata"

    def fetch_one(stub_id: str) -> Optional[Dict[str, Any]]:
        r = requests.get(
            f"{GMAIL_API_BASE}/messages/{stub_id}",
            headers=headers,
            params={"format": fmt},
            timeout=12,
        )
        if not r.ok:
            return None
        return _parse_gmail_message_json(r.json(), include_full_body=include_full_body)

    ids = [str(s.get("id")) for s in stubs if s.get("id")]
    results: List[Dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=min(8, len(ids))) as pool:
        for item in pool.map(fetch_one, ids):
            if item:
                results.append(item)
    return results


def get_single_gmail_message(*, access_token: str, message_id: str) -> Dict[str, Any]:
    resp = requests.get(
        f"{GMAIL_API_BASE}/messages/{message_id}",
        headers={"Authorization": f"Bearer {access_token}"},
        params={"format": "full"},
        timeout=12,
    )
    _check_gmail_response(resp)
    return _parse_gmail_message_json(resp.json(), include_full_body=True)


def execute_gmail_message_action(
    *,
    access_token: str,
    message_id: str,
    action: str,
) -> Dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    act = action.strip().lower()

    if act == "trash":
        resp = requests.post(f"{GMAIL_API_BASE}/messages/{message_id}/trash", headers=headers, timeout=10)
        _check_gmail_response(resp)
        return {"id": message_id, "action": "trash", "labelIds": resp.json().get("labelIds", [])}

    if act == "untrash":
        resp = requests.post(f"{GMAIL_API_BASE}/messages/{message_id}/untrash", headers=headers, timeout=10)
        _check_gmail_response(resp)
        return {"id": message_id, "action": "untrash", "labelIds": resp.json().get("labelIds", [])}

    action_map: Dict[str, Tuple[List[str], List[str]]] = {
        "mark_read": ([], ["UNREAD"]),
        "mark_unread": (["UNREAD"], []),
        "star": (["STARRED"], []),
        "unstar": ([], ["STARRED"]),
        "archive": ([], ["INBOX"]),
        "move_to_inbox": (["INBOX"], []),
        "mark_important": (["IMPORTANT"], []),
        "unmark_important": ([], ["IMPORTANT"]),
    }
    if act not in action_map:
        raise ValueError(f"Unsupported Gmail action: {action}")

    add_labels, remove_labels = action_map[act]
    resp = requests.post(
        f"{GMAIL_API_BASE}/messages/{message_id}/modify",
        headers=headers,
        json={"addLabelIds": add_labels, "removeLabelIds": remove_labels},
        timeout=10,
    )
    _check_gmail_response(resp)
    data = resp.json()
    return {"id": data.get("id", message_id), "action": act, "labelIds": data.get("labelIds", [])}


def build_encoded_mime_email(
    *,
    to: str,
    subject: str,
    body: str,
    cc: Optional[str] = None,
    bcc: Optional[str] = None,
    in_reply_to: Optional[str] = None,
    references: Optional[str] = None,
) -> str:
    msg = EmailMessage()
    msg["To"] = to.strip()
    if cc and cc.strip():
        msg["Cc"] = cc.strip()
    if bcc and bcc.strip():
        msg["Bcc"] = bcc.strip()
    msg["Subject"] = subject.strip() or "(No Subject)"
    if in_reply_to and in_reply_to.strip():
        msg["In-Reply-To"] = in_reply_to.strip()
        refs = f"{references.strip()} {in_reply_to.strip()}".strip() if references else in_reply_to.strip()
        msg["References"] = refs
    msg.set_content(body or "")
    return base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")


def _approval_secret() -> bytes:
    raw = (
        os.getenv("EMAIL_OTP_SECRET")
        or os.getenv("FIREBASE_API_KEY")
        or "ayron-gmail-send-approval-secret"
    )
    return raw.encode("utf-8")


def issue_send_approval_token(uid: str) -> str:
    payload = {
        "uid": uid,
        "iat": int(datetime.now(timezone.utc).timestamp()),
        "jti": uuid.uuid4().hex[:12],
    }
    b64 = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_approval_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_send_approval_token(token: str, uid: str, max_age_seconds: int = 7200) -> bool:
    if not token or "." not in token:
        return False
    b64, sig = token.rsplit(".", 1)
    expected = hmac.new(_approval_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return False
    try:
        padded = b64 + "=" * (-len(b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if str(data.get("uid") or "") != uid:
            return False
        now_ts = int(datetime.now(timezone.utc).timestamp())
        return (now_ts - int(data.get("iat", 0))) <= max_age_seconds
    except Exception:
        return False


def create_gmail_draft(
    *,
    access_token: str,
    to: str,
    subject: str,
    body: str,
    cc: Optional[str] = None,
    thread_id: Optional[str] = None,
    in_reply_to: Optional[str] = None,
    references: Optional[str] = None,
) -> Dict[str, Any]:
    raw_mime = build_encoded_mime_email(
        to=to,
        subject=subject,
        body=body,
        cc=cc,
        in_reply_to=in_reply_to,
        references=references,
    )
    msg_obj: Dict[str, Any] = {"raw": raw_mime}
    if thread_id:
        msg_obj["threadId"] = thread_id

    resp = requests.post(
        f"{GMAIL_API_BASE}/drafts",
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        json={"message": msg_obj},
        timeout=12,
    )
    _check_gmail_response(resp)
    data = resp.json()
    return {
        "draftId": data.get("id"),
        "messageId": (data.get("message") or {}).get("id"),
        "threadId": (data.get("message") or {}).get("threadId"),
    }


def send_approved_gmail_message(
    *,
    access_token: str,
    uid: str,
    approved_by_user: bool,
    approval_token: str,
    to: str,
    subject: str,
    body: str,
    cc: Optional[str] = None,
    bcc: Optional[str] = None,
    thread_id: Optional[str] = None,
    in_reply_to: Optional[str] = None,
    references: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Transmits an email via Gmail API ONLY after verifying explicit human approval.
    """
    if not approved_by_user or not verify_send_approval_token(approval_token, uid):
        raise PermissionError(
            "Explicit user approval is required before sending any email."
        )
    if not to or "@" not in to:
        raise ValueError("Enter a valid recipient email address (To).")

    raw_mime = build_encoded_mime_email(
        to=to,
        subject=subject,
        body=body,
        cc=cc,
        bcc=bcc,
        in_reply_to=in_reply_to,
        references=references,
    )
    payload: Dict[str, Any] = {"raw": raw_mime}
    if thread_id:
        payload["threadId"] = thread_id

    resp = requests.post(
        f"{GMAIL_API_BASE}/messages/send",
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=14,
    )
    _check_gmail_response(resp)
    sent = resp.json()
    return {
        "id": sent.get("id"),
        "threadId": sent.get("threadId"),
        "labelIds": sent.get("labelIds", []),
        "to": to,
        "subject": subject,
    }


# ============================================================================
# GEMINI AI GMAIL + AUTOMATIC CALENDAR EXTRACTION ORCHESTRATOR
# ============================================================================

def hydrate_proposals_with_reply_headers(
    proposals: List[PendingEmailProposalSchema],
    recent_emails: List[Dict[str, Any]],
    uid: str,
) -> List[Dict[str, Any]]:
    by_id = {str(m.get("id")): m for m in recent_emails if m.get("id")}
    approval_token = issue_send_approval_token(uid)
    hydrated: List[Dict[str, Any]] = []

    for prop in proposals:
        orig = by_id.get(prop.reply_to_message_id or "") if prop.reply_to_message_id else None
        to_addr = prop.to.strip()
        subj = prop.subject.strip()
        thread_id = prop.thread_id
        in_reply_to = None
        references = None

        if orig:
            if not to_addr or "@" not in to_addr:
                to_addr = orig.get("replyTo") or orig.get("fromEmail") or to_addr
            if not subj.lower().startswith("re:") and orig.get("subject"):
                subj = f"Re: {orig['subject']}"
            thread_id = thread_id or orig.get("threadId")
            in_reply_to = orig.get("rfcMessageId") or None
            references = orig.get("references") or None

        hydrated.append({
            "proposalId": f"mail-{uuid.uuid4().hex[:8]}",
            "to": to_addr,
            "cc": (prop.cc or "").strip(),
            "subject": subj or "(No Subject)",
            "body": prop.body.strip(),
            "threadId": thread_id,
            "replyToMessageId": prop.reply_to_message_id,
            "inReplyTo": in_reply_to,
            "references": references,
            "reason": prop.reason,
            "requiresApproval": True,
            "approvalToken": approval_token,
        })
    return hydrated


def run_gmail_workspace_agent(
    *,
    api_key: str,
    uid: str,
    user_prompt: str,
    recent_emails: List[Dict[str, Any]],
    utc_offset_minutes: int,
    timezone_name: str,
    preferred_model: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Analyzes user prompt + recent Gmail messages using Gemini structured output:
    - Summarizes / answers questions on recent emails
    - Prepares direct emails & threaded replies (gated by user approval token!)
    - Executes requested mailbox mutations (star, archive, mark read/unread, trash)
    - Automatically extracts calendar events/deadlines/meetings from emails for Google Calendar!
    """
    tz = build_tz(utc_offset_minutes)
    now_dt = datetime.now(tz)

    emails_context = "\n\n".join(
        f"[{idx + 1}] id={m['id']} | threadId={m.get('threadId')} | "
        f"Status={'UNREAD' if m.get('isUnread') else 'READ'}{', STARRED' if m.get('isStarred') else ''}\n"
        f"    From: {m.get('from')}\n"
        f"    Date: {m.get('dateHeader') or m.get('dateIso')}\n"
        f"    Subject: {m.get('subject')}\n"
        f"    Body Excerpt: {(m.get('body') or m.get('snippet') or '')[:1400]}"
        for idx, m in enumerate(recent_emails[:12])
    ) or "(No recent emails matched or inbox is empty.)"

    system_instruction = (
        "You are Ayron Gmail & Calendar Autonomous Controller.\n"
        "You have full visibility into the user's recent Gmail messages provided below.\n\n"
        "CRITICAL RULES:\n"
        "1. SENDING & REPLYING TO EMAILS (MANDATORY USER APPROVAL):\n"
        "   - Whenever the user wants to send a direct email or reply to an email, populate `email_proposals_requiring_approval`.\n"
        "   - NEVER claim the email has already been sent! Say clearly that you have drafted it below and it awaits their 'Approve & Send' click.\n"
        "   - When replying to one of the Recent Emails, include its exact `reply_to_message_id` and `thread_id`.\n"
        "2. AUTOMATIC CALENDAR EXTRACTION FROM EMAILS:\n"
        "   - When the user asks to extract/add events from their emails to Google Calendar (or when an email clearly invites/schedules a meeting, quiz, exam, flight, interview, or deadline and the user wants action taken on it), populate `calendar_events_from_emails` with exact ISO-8601 `start_iso` and `end_iso` in the user's timezone.\n"
        "   - These calendar events WILL be added automatically to Google Calendar!\n"
        "3. FULL MAILBOX ACTIONS:\n"
        "   - When the user asks to mark read/unread, star/unstar, archive, move to inbox, or trash specific emails, populate `mailbox_mutations` using the exact `id` from Recent Emails."
    )

    user_payload = (
        f"Current Local Time: {now_dt.isoformat()} ({timezone_name}, {now_dt.strftime('%A, %b %d, %Y')})\n\n"
        f"=== RECENT GMAIL MESSAGES ===\n{emails_context}\n\n"
        f"=== USER INSTRUCTION ===\n{user_prompt.strip()}"
    )

    plan, model_used = invoke_gemini_structured(
        api_key=api_key,
        system_instruction=system_instruction,
        user_prompt=user_payload,
        schema_model=GmailWorkspaceAgentPlanSchema,
        preferred_model=preferred_model,
    )

    proposals = hydrate_proposals_with_reply_headers(
        plan.email_proposals_requiring_approval,
        recent_emails,
        uid,
    )
    calendar_events = normalize_home_fixed_events(
        plan.calendar_events_from_emails,
        tz,
        now_dt,
    )

    return {
        "intent": plan.intent,
        "reply": plan.assistant_reply,
        "emailProposals": proposals,
        "mailboxMutations": [m.model_dump() for m in plan.mailbox_mutations],
        "extractedCalendarEvents": calendar_events,
        "modelUsed": model_used,
    }
