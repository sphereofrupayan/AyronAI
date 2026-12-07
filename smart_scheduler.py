"""
AI-Powered Smart Scheduler Engine for Ayron Workspace.

Combines:
1. Google Gemini Interactions API (`google-genai`, free-tier models led by
   `gemini-4-hydrogen`, falling back to `gemini-3.8-flash` & `gemini-3.5-flash-lite`)
   for natural-language prompt understanding, task extraction, priority/deadline
   analysis, and timetable optimization.
2. Deterministic Free/Busy interval algebra to guarantee zero conflicts with
   existing Google Calendar events, breaks, and transition buffers.
3. Google OAuth 2.0 (server-side Authorization Code + PKCE/HMAC state with refresh
   tokens AND client-side Firebase Google OAuth access token support) + Google
   Calendar REST API v3 for conflict checking, multi-task batch scheduling,
   completion tracking, and automatic rescheduling of unfinished tasks.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import math
import os
import secrets
import uuid
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple
from urllib.parse import urlencode

import requests
from google import genai
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

# Free-tier Gemini Developer API models (verified free-of-charge on Google AI Studio)
DEFAULT_GEMINI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemma-4-26b-a4b-it",
]

GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke"
GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v2/userinfo"
GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3"

GOOGLE_CALENDAR_SCOPES = [
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/calendar.readonly",
    "https://www.googleapis.com/auth/gmail.modify",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.compose",
    "https://www.googleapis.com/auth/userinfo.email",
]

# Google Calendar event color IDs mapped by task priority
PRIORITY_GCAL_COLOR = {
    "critical": "11",  # Tomato Red
    "high": "6",       # Tangerine Orange
    "medium": "9",     # Blueberry
    "low": "2",        # Sage Green
}

PRIORITY_RANK = {
    "critical": 0,
    "high": 1,
    "medium": 2,
    "low": 3,
}

LOCAL_TOKEN_CACHE_FILE = (
    Path("/tmp/.calendar_tokens.local.json")
    if os.getenv("VERCEL")
    else Path(__file__).parent / ".calendar_tokens.local.json"
)


# ============================================================================
# PYDANTIC STRUCTURED OUTPUT SCHEMAS FOR GEMINI API
# ============================================================================

class ExtractedTaskSchema(BaseModel):
    task_id: str = Field(description="Stable short identifier for this task (keep existing task_id if provided, otherwise generate e.g. 'task-1').")
    title: str = Field(description="Clear, concise, actionable task title.")
    priority: Literal["critical", "high", "medium", "low"] = Field(
        description="Task priority inferred from urgency, impact, and deadlines."
    )
    estimated_minutes: int = Field(
        description="Total estimated duration in minutes (minimum 15, multiples of 15 preferred)."
    )
    deadline_iso: Optional[str] = Field(
        default=None,
        description="Optional ISO-8601 deadline timestamp in the user's local timezone (e.g. '2026-12-04T17:00:00+05:30'), or null if no deadline."
    )
    category: Literal["DEEP_WORK", "STUDY", "MEETING_PREP", "ADMIN", "HEALTH", "PERSONAL"] = Field(
        description="Task category."
    )
    preferred_window: Literal["morning", "afternoon", "evening", "any"] = Field(
        description="Preferred time of day based on user prompt or cognitive demand."
    )
    splittable: bool = Field(
        description="True if this task can be split into multiple focused sessions (recommended for tasks > 90 minutes)."
    )
    notes: str = Field(
        description="Brief execution tip, subtask checklist, or constraint extracted from user prompt."
    )


class ScheduledBlockSchema(BaseModel):
    task_id: str = Field(description="Matching task_id from extracted_tasks.")
    title: str = Field(description="Display title for the timetable slot.")
    part_label: Optional[str] = Field(
        default=None,
        description="Optional session label if split across multiple blocks, e.g. 'Session 1/2', else null."
    )
    priority: Literal["critical", "high", "medium", "low"] = Field(description="Priority level.")
    category: Literal["DEEP_WORK", "STUDY", "MEETING_PREP", "ADMIN", "HEALTH", "PERSONAL"] = Field(
        description="Category tag."
    )
    start_iso: str = Field(
        description="Exact ISO-8601 start datetime strictly inside one of the provided conflict-free available windows."
    )
    end_iso: str = Field(
        description="Exact ISO-8601 end datetime strictly inside the same available window."
    )
    duration_minutes: int = Field(description="Duration of this scheduled block in minutes.")
    deadline_iso: Optional[str] = Field(default=None, description="Task deadline ISO string if any.")
    reasoning: str = Field(
        description="1-sentence explanation of why this time slot is optimal (priority, deadline, energy, conflict avoidance)."
    )


class UnscheduledItemSchema(BaseModel):
    task_id: str = Field(description="Task ID that could not be fully scheduled.")
    title: str = Field(description="Task title.")
    remaining_minutes: int = Field(description="Unscheduled minutes remaining.")
    reason: str = Field(description="Why it could not fit and concrete recommendation.")


class GeminiTimetablePlanSchema(BaseModel):
    extracted_tasks: List[ExtractedTaskSchema] = Field(
        description="Complete list of tasks analyzed from the user prompt and task queue."
    )
    scheduled_blocks: List[ScheduledBlockSchema] = Field(
        description="Chronologically ordered, non-overlapping scheduled timetable blocks."
    )
    unscheduled_tasks: List[UnscheduledItemSchema] = Field(
        description="Any tasks or remaining minutes that could not fit within available free slots."
    )
    strategy_summary: str = Field(
        description="2-3 sentence executive summary of how priorities, deadlines, focus energy, and Google Calendar conflicts were balanced."
    )
    warnings: List[str] = Field(
        description="Important deadline risks, overload warnings, or scheduling notes (empty list if none)."
    )


class TaskParseOnlySchema(BaseModel):
    tasks: List[ExtractedTaskSchema] = Field(
        description="Structured tasks extracted from the user's natural-language prompt."
    )
    inferred_horizon: Literal["daily", "weekly"] = Field(
        description="Whether the user's prompt implies a single-day plan ('daily') or multi-day plan ('weekly')."
    )
    inferred_work_start: Optional[str] = Field(
        default=None,
        description="Optional HH:MM 24-hour work start time if mentioned in prompt, else null."
    )
    inferred_work_end: Optional[str] = Field(
        default=None,
        description="Optional HH:MM 24-hour work end time if mentioned in prompt, else null."
    )
    summary: str = Field(description="1-sentence summary of extracted tasks and priorities.")


# ============================================================================
# TIMEZONE & INTERVAL UTILITIES
# ============================================================================

def build_tz(utc_offset_minutes: int = 330) -> timezone:
    """Builds a fixed-offset timezone safely across Windows/Linux without tzdata dependency."""
    clamped = max(-720, min(840, int(utc_offset_minutes)))
    return timezone(timedelta(minutes=clamped))


def parse_hhmm(value: str, fallback: Tuple[int, int] = (9, 0)) -> Tuple[int, int]:
    try:
        parts = str(value or "").strip().split(":")
        h, m = int(parts[0]), int(parts[1])
        if 0 <= h <= 23 and 0 <= m <= 59:
            return h, m
    except (ValueError, IndexError):
        pass
    return fallback


def parse_iso_to_tz(iso_str: Optional[str], tz: timezone) -> Optional[datetime]:
    if not iso_str or not isinstance(iso_str, str):
        return None
    cleaned = iso_str.strip()
    if not cleaned:
        return None
    try:
        if cleaned.endswith("Z"):
            cleaned = cleaned[:-1] + "+00:00"
        # Handle date-only strings like "2026-12-03"
        if len(cleaned) == 10 and cleaned[4] == "-" and cleaned[7] == "-":
            dt_date = date.fromisoformat(cleaned)
            return datetime(dt_date.year, dt_date.month, dt_date.day, 23, 59, tzinfo=tz)
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            return dt.replace(tzinfo=tz)
        return dt.astimezone(tz)
    except ValueError:
        return None


def ceil_dt_to_15m(dt: datetime) -> datetime:
    minute_mod = dt.minute % 15
    if minute_mod == 0 and dt.second == 0 and dt.microsecond == 0:
        return dt
    delta_mins = 15 - minute_mod
    rounded = dt.replace(second=0, microsecond=0) + timedelta(minutes=delta_mins)
    return rounded


def subtract_intervals(
    base_intervals: List[Tuple[datetime, datetime]],
    busy_intervals: List[Tuple[datetime, datetime]],
) -> List[Tuple[datetime, datetime]]:
    """Subtracts all busy intervals from base free intervals cleanly."""
    free = list(base_intervals)
    for b_start, b_end in busy_intervals:
        if b_end <= b_start:
            continue
        next_free: List[Tuple[datetime, datetime]] = []
        for f_start, f_end in free:
            if b_end <= f_start or b_start >= f_end:
                next_free.append((f_start, f_end))
            else:
                if f_start < b_start:
                    next_free.append((f_start, b_start))
                if b_end < f_end:
                    next_free.append((b_end, f_end))
        free = next_free
    return free


def compute_free_windows(
    *,
    start_date: date,
    horizon_days: int,
    work_start: str,
    work_end: str,
    break_start: Optional[str],
    break_end: Optional[str],
    buffer_minutes: int,
    existing_events: List[Dict[str, Any]],
    tz: timezone,
    now_dt: datetime,
    active_weekdays: Optional[List[int]] = None,
    ignore_event_ids: Optional[set] = None,
) -> List[Tuple[datetime, datetime]]:
    """
    Computes conflict-free scheduling windows across [start_date, start_date + horizon_days).
    Subtracts past hours, daily break windows, and existing Google Calendar busy events
    (padded by buffer_minutes).
    """
    ws_h, ws_m = parse_hhmm(work_start, (9, 0))
    we_h, we_m = parse_hhmm(work_end, (21, 0))
    if (we_h, we_m) <= (ws_h, ws_m):
        we_h, we_m = min(23, ws_h + 8), ws_m

    has_break = bool(break_start and break_end)
    bs_h, bs_m = parse_hhmm(break_start or "", (13, 0))
    be_h, be_m = parse_hhmm(break_end or "", (14, 0))

    ignore_ids = ignore_event_ids or set()
    pad = timedelta(minutes=max(0, min(60, int(buffer_minutes))))
    earliest_start = ceil_dt_to_15m(now_dt + timedelta(minutes=5))

    # Convert existing Google Calendar events to padded busy tuples
    busy_ranges: List[Tuple[datetime, datetime]] = []
    for ev in existing_events:
        ev_id = str(ev.get("id") or "")
        if ev_id and ev_id in ignore_ids:
            continue
        if ev.get("status") == "cancelled":
            continue
        if ev.get("transparency") == "transparent":
            continue
        # Skip all-day informational holidays/birthdays unless marked opaque busy timed event
        if ev.get("allDay"):
            continue
        s_dt = parse_iso_to_tz(ev.get("start"), tz)
        e_dt = parse_iso_to_tz(ev.get("end"), tz)
        if s_dt and e_dt and e_dt > s_dt:
            busy_ranges.append((s_dt - pad, e_dt + pad))

    allowed_py_weekdays: Optional[set] = None
    if active_weekdays:
        # JS weekday 0=Sun..6=Sat -> Python weekday 0=Mon..6=Sun
        allowed_py_weekdays = {(int(d) - 1) % 7 for d in active_weekdays if 0 <= int(d) <= 6}

    windows: List[Tuple[datetime, datetime]] = []
    for offset in range(max(1, min(14, horizon_days))):
        day = start_date + timedelta(days=offset)
        if allowed_py_weekdays is not None and day.weekday() not in allowed_py_weekdays:
            continue

        day_start = datetime(day.year, day.month, day.day, ws_h, ws_m, tzinfo=tz)
        day_end = datetime(day.year, day.month, day.day, we_h, we_m, tzinfo=tz)

        if day_end <= earliest_start:
            continue
        if day_start < earliest_start:
            day_start = earliest_start
        if day_end <= day_start:
            continue

        day_base = [(day_start, day_end)]
        day_busy = list(busy_ranges)

        if has_break and (be_h, be_m) > (bs_h, bs_m):
            b_start = datetime(day.year, day.month, day.day, bs_h, bs_m, tzinfo=tz)
            b_end = datetime(day.year, day.month, day.day, be_h, be_m, tzinfo=tz)
            day_busy.append((b_start, b_end))

        day_free = subtract_intervals(day_base, day_busy)
        for s_dt, e_dt in day_free:
            aligned_start = ceil_dt_to_15m(s_dt) if s_dt != day_start else s_dt
            duration_mins = int((e_dt - aligned_start).total_seconds() // 60)
            if duration_mins >= 15:
                windows.append((aligned_start, e_dt))

    return windows


# ============================================================================
# GEMINI API CLIENT & STRUCTURED INVOCATION
# ============================================================================

def resolve_gemini_api_key(override_key: Optional[str] = None) -> Optional[str]:
    if override_key and override_key.strip():
        return override_key.strip()
    env_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    return env_key or None


def get_gemini_model_candidates(preferred_model: Optional[str] = None) -> List[str]:
    chosen = (preferred_model or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODELS[0]).strip()
    chain = [chosen] if chosen else []
    for fallback in DEFAULT_GEMINI_MODELS:
        if fallback not in chain:
            chain.append(fallback)
    return chain


def _strip_json_fences(raw: str) -> str:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.I)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


def _fallback_structured_via_configured_provider(
    *,
    system_instruction: str,
    user_prompt: str,
    schema_model: type[BaseModel],
    images: Optional[List[Dict[str, str]]] = None,
) -> Optional[Tuple[BaseModel, str]]:
    """
    Zero-downtime high-availability fallback used ONLY when all free-tier Gemini
    models simultaneously return 503/429 high-demand spikes. Validates output against
    the exact same Pydantic `schema_model`.
    """
    schema_str = json.dumps(schema_model.model_json_schema())
    strict_sys = (
        f"{system_instruction}\n\n"
        "Respond ONLY with valid JSON conforming strictly to this JSON Schema (no markdown fences, no extra keys):\n"
        f"{schema_str}"
    )

    # For multimodal image requests, try OpenAI vision if configured on server
    openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    if images and openai_key:
        try:
            content_parts: List[Dict[str, Any]] = [{"type": "text", "text": user_prompt}]
            for img in images[:4]:
                b64 = str(img.get("data") or "").strip()
                mime = str(img.get("mimeType") or "image/jpeg").strip()
                url = b64 if b64.startswith("data:") else f"data:{mime};base64,{b64}"
                content_parts.append({"type": "image_url", "image_url": {"url": url}})
            oa_model = (os.getenv("OPENAI_MODEL") or "gpt-4o-mini").strip()
            r = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                json={
                    "model": oa_model,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": strict_sys},
                        {"role": "user", "content": content_parts},
                    ],
                },
                timeout=35,
            )
            if r.ok:
                txt = _strip_json_fences(r.json()["choices"][0]["message"]["content"])
                return schema_model.model_validate_json(txt), f"{oa_model}-fallback"
        except Exception as exc:
            logger.warning("Multimodal HA fallback failed: %s", exc)

    # For text structured requests, try Groq free-tier first, then OpenAI if configured
    groq_key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not images and groq_key:
        try:
            from groq import Groq
            g_client = Groq(api_key=groq_key)
            resp = g_client.chat.completions.create(
                model="openai/gpt-oss-120b",
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": strict_sys},
                    {"role": "user", "content": user_prompt},
                ],
            )
            txt = _strip_json_fences(resp.choices[0].message.content or "")
            return schema_model.model_validate_json(txt), "gemini-ha-groq-fallback"
        except Exception as exc:
            logger.warning("Groq HA structured fallback failed: %s", exc)

    if not images and openai_key:
        try:
            oa_model = (os.getenv("OPENAI_MODEL") or "gpt-4o-mini").strip()
            r = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {openai_key}", "Content-Type": "application/json"},
                json={
                    "model": oa_model,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": strict_sys},
                        {"role": "user", "content": user_prompt},
                    ],
                },
                timeout=30,
            )
            if r.ok:
                txt = _strip_json_fences(r.json()["choices"][0]["message"]["content"])
                return schema_model.model_validate_json(txt), f"{oa_model}-fallback"
        except Exception as exc:
            logger.warning("OpenAI HA structured fallback failed: %s", exc)

    return None


def invoke_gemini_structured(
    *,
    api_key: str,
    system_instruction: str,
    user_prompt: str,
    schema_model: type[BaseModel],
    preferred_model: Optional[str] = None,
) -> Tuple[BaseModel, str]:
    """
    Calls the Gemini Interactions API (`client.interactions.create`) using the official
    `google-genai` SDK with strict JSON schema validation and free-tier model fallback.
    """
    client = genai.Client(
        api_key=api_key,
        http_options={"retry_options": {"attempts": 1}},
    )
    candidates = get_gemini_model_candidates(preferred_model)
    json_schema = schema_model.model_json_schema()
    last_error: Optional[Exception] = None

    for model_name in candidates:
        try:
            interaction = client.interactions.create(
                model=model_name,
                system_instruction=system_instruction,
                input=user_prompt,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": json_schema,
                },
                store=False,
                timeout=25.0,
            )
            raw_text = (interaction.output_text or "").strip()
            if not raw_text:
                raise ValueError(f"Model {model_name} returned an empty response.")
            parsed = schema_model.model_validate_json(raw_text)
            return parsed, model_name
        except Exception as exc:
            last_error = exc
            err_msg = str(exc).lower()
            # Immediately fail on invalid API key instead of retrying models
            if "api_key_invalid" in err_msg or "api key not valid" in err_msg or "401" in err_msg:
                raise RuntimeError(
                    "Invalid Gemini API key. Generate a valid free-tier key at https://aistudio.google.com/api-keys."
                ) from exc
            logger.warning("Gemini model %s failed (%s); trying next free-tier fallback.", model_name, exc)

    ha_result = _fallback_structured_via_configured_provider(
        system_instruction=system_instruction,
        user_prompt=user_prompt,
        schema_model=schema_model,
        images=None,
    )
    if ha_result is not None:
        return ha_result

    raise RuntimeError(f"Gemini scheduling request failed: {last_error}")


# ============================================================================
# DETERMINISTIC POST-VALIDATOR & AUTO-PACKER (100% CONFLICT-FREE GUARANTEE)
# ============================================================================

def _window_preference_score(dt: datetime, preferred_window: str) -> int:
    hour = dt.hour
    if preferred_window == "morning":
        return 0 if 5 <= hour < 12 else (1 if 12 <= hour < 16 else 2)
    if preferred_window == "afternoon":
        return 0 if 12 <= hour < 17 else 1
    if preferred_window == "evening":
        return 0 if 17 <= hour <= 23 else 1
    return 0


def validate_and_repair_schedule(
    *,
    gemini_plan: GeminiTimetablePlanSchema,
    input_tasks: List[Dict[str, Any]],
    free_windows: List[Tuple[datetime, datetime]],
    buffer_minutes: int,
    max_block_minutes: int,
    tz: timezone,
) -> Dict[str, Any]:
    """
    Verifies every scheduled block produced by Gemini against `free_windows` and
    other placed blocks. Keeps valid AI placements intact, and deterministically
    packs any overlapping or unplaced task minutes into remaining conflict-free slots.
    """
    buf = timedelta(minutes=max(0, min(60, int(buffer_minutes))))
    max_chunk = max(30, min(240, int(max_block_minutes or 90)))

    # Merge input task metadata (like existing googleEventId or completion state) with Gemini tasks
    input_by_id = {str(t.get("id") or t.get("task_id")): t for t in input_tasks if t.get("id") or t.get("task_id")}
    tasks_map: Dict[str, Dict[str, Any]] = {}

    for et in gemini_plan.extracted_tasks:
        tid = et.task_id or f"task-{uuid.uuid4().hex[:8]}"
        orig = input_by_id.get(tid, {})
        est_mins = max(15, min(960, int(round(et.estimated_minutes / 5) * 5)))
        tasks_map[tid] = {
            "id": tid,
            "title": et.title.strip(),
            "priority": et.priority,
            "estimatedMinutes": est_mins,
            "deadlineIso": et.deadline_iso or orig.get("deadlineIso"),
            "category": et.category,
            "preferredWindow": et.preferred_window,
            "splittable": et.splittable,
            "notes": et.notes,
            "completed": bool(orig.get("completed", False)),
            "googleEventId": orig.get("googleEventId"),
            "rescheduleCount": int(orig.get("rescheduleCount") or 0),
        }

    # Ensure no explicitly passed pending input task was accidentally dropped by the LLM
    for tid, orig in input_by_id.items():
        if orig.get("completed"):
            continue
        if tid not in tasks_map and orig.get("title"):
            tasks_map[tid] = {
                "id": tid,
                "title": str(orig.get("title")).strip(),
                "priority": orig.get("priority") if orig.get("priority") in PRIORITY_RANK else "medium",
                "estimatedMinutes": max(15, int(orig.get("estimatedMinutes") or orig.get("durationMinutes") or 45)),
                "deadlineIso": orig.get("deadlineIso") or None,
                "category": orig.get("category") or "DEEP_WORK",
                "preferredWindow": orig.get("preferredWindow") or "any",
                "splittable": bool(orig.get("splittable", True)),
                "notes": str(orig.get("notes") or ""),
                "completed": False,
                "googleEventId": orig.get("googleEventId"),
                "rescheduleCount": int(orig.get("rescheduleCount") or 0),
            }

    remaining_free = list(free_windows)
    accepted_blocks: List[Dict[str, Any]] = []
    scheduled_mins_by_task: Dict[str, int] = {tid: 0 for tid in tasks_map}

    def fits_inside_free(s_dt: datetime, e_dt: datetime) -> bool:
        for fw_s, fw_e in remaining_free:
            if s_dt >= fw_s - timedelta(seconds=30) and e_dt <= fw_e + timedelta(seconds=30):
                return True
        return False

    # Pass 1: Validate & accept conflict-free Gemini placements
    for block in sorted(gemini_plan.scheduled_blocks, key=lambda b: b.start_iso):
        s_dt = parse_iso_to_tz(block.start_iso, tz)
        e_dt = parse_iso_to_tz(block.end_iso, tz)
        if not s_dt or not e_dt or e_dt <= s_dt:
            continue
        dur = int(round((e_dt - s_dt).total_seconds() / 60))
        if dur < 15:
            continue

        tid = block.task_id if block.task_id in tasks_map else None
        if tid is None:
            # Match by title if task_id differed slightly
            for cand_id, t_info in tasks_map.items():
                if t_info["title"].lower() == block.title.strip().lower():
                    tid = cand_id
                    break
        if tid is None:
            tid = f"task-{uuid.uuid4().hex[:8]}"
            tasks_map[tid] = {
                "id": tid,
                "title": block.title.strip(),
                "priority": block.priority,
                "estimatedMinutes": dur,
                "deadlineIso": block.deadline_iso,
                "category": block.category,
                "preferredWindow": "any",
                "splittable": True,
                "notes": "",
                "completed": False,
                "googleEventId": None,
                "rescheduleCount": 0,
            }
            scheduled_mins_by_task[tid] = 0

        if fits_inside_free(s_dt, e_dt):
            task_meta = tasks_map[tid]
            accepted_blocks.append({
                "blockId": f"blk-{uuid.uuid4().hex[:8]}",
                "taskId": tid,
                "title": task_meta["title"],
                "partLabel": block.part_label,
                "priority": task_meta["priority"],
                "category": task_meta["category"],
                "startIso": s_dt.isoformat(),
                "endIso": e_dt.isoformat(),
                "durationMinutes": dur,
                "deadlineIso": task_meta["deadlineIso"],
                "reasoning": block.reasoning,
                "completed": False,
                "googleEventId": task_meta.get("googleEventId"),
                "rescheduleCount": task_meta.get("rescheduleCount", 0),
            })
            scheduled_mins_by_task[tid] = scheduled_mins_by_task.get(tid, 0) + dur
            # Carve [s_dt - buf, e_dt + buf] out of remaining_free
            remaining_free = subtract_intervals(remaining_free, [(s_dt - buf, e_dt + buf)])

    # Pass 2: Deterministically pack any task minutes that Gemini missed or placed with slight overlap
    def task_urgency_key(t: Dict[str, Any]) -> Tuple[int, float, int]:
        d_dt = parse_iso_to_tz(t.get("deadlineIso"), tz)
        deadline_epoch = d_dt.timestamp() if d_dt else float("inf")
        return (
            PRIORITY_RANK.get(t["priority"], 2),
            deadline_epoch,
            -t["estimatedMinutes"],
        )

    unscheduled_report: List[Dict[str, Any]] = []
    warnings = list(gemini_plan.warnings or [])

    for task in sorted(tasks_map.values(), key=task_urgency_key):
        tid = task["id"]
        needed = task["estimatedMinutes"] - scheduled_mins_by_task.get(tid, 0)
        if needed < 10:
            continue

        deadline_dt = parse_iso_to_tz(task.get("deadlineIso"), tz)
        splittable = task["splittable"] or task["estimatedMinutes"] > max_chunk
        part_num = 1 + sum(1 for b in accepted_blocks if b["taskId"] == tid)

        while needed >= 15 and remaining_free:
            chunk_target = min(needed, max_chunk) if splittable else needed
            # Sort candidate windows by: before-deadline first, preferred time window, then earliest
            scored_windows: List[Tuple[Tuple[int, int, float], int, datetime, datetime]] = []
            for idx, (fw_s, fw_e) in enumerate(remaining_free):
                avail_mins = int((fw_e - fw_s).total_seconds() // 60)
                if avail_mins < (30 if splittable and chunk_target >= 30 else min(15, chunk_target)):
                    continue
                if not splittable and avail_mins < chunk_target:
                    continue
                late_flag = 1 if (deadline_dt and fw_s >= deadline_dt) else 0
                pref_score = _window_preference_score(fw_s, task.get("preferredWindow", "any"))
                scored_windows.append(((late_flag, pref_score, fw_s.timestamp()), idx, fw_s, fw_e))

            if not scored_windows:
                break

            scored_windows.sort(key=lambda item: item[0])
            # Prefer a window that fits `chunk_target` cleanly without leaving a <15m tail
            chosen_tuple = scored_windows[0]
            for cand in scored_windows:
                cand_avail = int((cand[3] - cand[2]).total_seconds() // 60)
                if cand_avail >= chunk_target and cand[0][0] == chosen_tuple[0][0]:
                    chosen_tuple = cand
                    break

            _, _, chosen_s, chosen_e = chosen_tuple
            avail_mins = int((chosen_e - chosen_s).total_seconds() // 60)
            alloc_mins = min(chunk_target, avail_mins)
            alloc_mins = max(15, (alloc_mins // 5) * 5)
            # Avoid stranding a tiny <15m remainder when splitting across windows
            if 0 < (needed - alloc_mins) < 15 and (needed - 15) >= 15:
                alloc_mins = needed - 15
            slot_end = chosen_s + timedelta(minutes=alloc_mins)

            if deadline_dt and slot_end > deadline_dt:
                warn_msg = f'"{task["title"]}" extends past its deadline ({deadline_dt.strftime("%b %d, %I:%M %p")}) due to limited earlier availability.'
                if warn_msg not in warnings:
                    warnings.append(warn_msg)

            accepted_blocks.append({
                "blockId": f"blk-{uuid.uuid4().hex[:8]}",
                "taskId": tid,
                "title": task["title"],
                "partLabel": f"Part {part_num}" if (splittable and task["estimatedMinutes"] > alloc_mins) else None,
                "priority": task["priority"],
                "category": task["category"],
                "startIso": chosen_s.isoformat(),
                "endIso": slot_end.isoformat(),
                "durationMinutes": alloc_mins,
                "deadlineIso": task["deadlineIso"],
                "reasoning": f"Auto-aligned into conflict-free {task.get('preferredWindow', 'focus')} slot based on {task['priority']} priority.",
                "completed": False,
                "googleEventId": task.get("googleEventId") if part_num == 1 else None,
                "rescheduleCount": task.get("rescheduleCount", 0),
            })
            remaining_free = subtract_intervals(remaining_free, [(chosen_s - buf, slot_end + buf)])
            needed -= alloc_mins
            scheduled_mins_by_task[tid] = scheduled_mins_by_task.get(tid, 0) + alloc_mins
            part_num += 1

        if needed >= 15:
            unscheduled_report.append({
                "taskId": tid,
                "title": task["title"],
                "remainingMinutes": needed,
                "reason": "Not enough conflict-free working hours available in the selected horizon. Extend working hours or switch to Weekly view.",
            })

    # Relabel multi-part blocks cleanly (Session 1/N .. Session N/N)
    blocks_by_task: Dict[str, List[Dict[str, Any]]] = {}
    accepted_blocks.sort(key=lambda b: b["startIso"])
    for blk in accepted_blocks:
        blocks_by_task.setdefault(blk["taskId"], []).append(blk)
    for tid, blks in blocks_by_task.items():
        if len(blks) > 1:
            for idx, blk in enumerate(blks, start=1):
                blk["partLabel"] = f"Session {idx}/{len(blks)}"
                if idx > 1:
                    # Only the first session reuses an existing single Google Calendar event ID
                    blk["googleEventId"] = None

    total_free_mins = sum(int((e - s).total_seconds() // 60) for s, e in free_windows)
    total_scheduled_mins = sum(b["durationMinutes"] for b in accepted_blocks)

    return {
        "tasks": list(tasks_map.values()),
        "scheduledBlocks": accepted_blocks,
        "unscheduledTasks": unscheduled_report,
        "strategySummary": gemini_plan.strategy_summary,
        "warnings": warnings,
        "metrics": {
            "totalTasks": len(tasks_map),
            "scheduledBlocksCount": len(accepted_blocks),
            "scheduledMinutes": total_scheduled_mins,
            "availableFreeMinutes": total_free_mins,
            "utilizationPercent": round((total_scheduled_mins / total_free_mins) * 100, 1) if total_free_mins > 0 else 0.0,
        },
    }


# ============================================================================
# HIGH-LEVEL GEMINI SCHEDULING & AUTO-RESCHEDULING WORKFLOWS
# ============================================================================

def generate_optimized_timetable(
    *,
    api_key: str,
    prompt_text: str,
    tasks_input: List[Dict[str, Any]],
    existing_events: List[Dict[str, Any]],
    preferences: Dict[str, Any],
    utc_offset_minutes: int,
    timezone_name: str,
    preferred_model: Optional[str] = None,
    is_reschedule: bool = False,
) -> Dict[str, Any]:
    tz = build_tz(utc_offset_minutes)
    now_dt = datetime.now(tz)

    horizon = str(preferences.get("horizon") or "weekly").lower()
    horizon_days = 1 if horizon == "daily" else int(preferences.get("horizonDays") or 7)
    horizon_days = max(1, min(14, horizon_days))

    start_date_str = str(preferences.get("startDate") or "").strip()
    try:
        start_date = date.fromisoformat(start_date_str[:10]) if start_date_str else now_dt.date()
    except ValueError:
        start_date = now_dt.date()
    if start_date < now_dt.date():
        start_date = now_dt.date()

    work_start = str(preferences.get("workStart") or "09:00")
    work_end = str(preferences.get("workEnd") or "21:00")
    break_start = preferences.get("breakStart", "13:00")
    break_end = preferences.get("breakEnd", "14:00")
    buffer_minutes = int(preferences.get("bufferMinutes") if preferences.get("bufferMinutes") is not None else 10)
    max_block_minutes = int(preferences.get("maxBlockMinutes") or 90)
    active_weekdays = preferences.get("activeWeekdays")

    # Ignore Google Calendar event IDs belonging to tasks we are actively (re)scheduling
    rescheduled_gcal_ids = {
        str(t.get("googleEventId"))
        for t in tasks_input
        if t.get("googleEventId") and not t.get("completed")
    }

    free_windows = compute_free_windows(
        start_date=start_date,
        horizon_days=horizon_days,
        work_start=work_start,
        work_end=work_end,
        break_start=break_start,
        break_end=break_end,
        buffer_minutes=buffer_minutes,
        existing_events=existing_events,
        tz=tz,
        now_dt=now_dt,
        active_weekdays=active_weekdays,
        ignore_event_ids=rescheduled_gcal_ids,
    )

    windows_text = "\n".join(
        f"  - Window {i + 1}: {s.isoformat()} to {e.isoformat()} ({int((e - s).total_seconds() // 60)} mins)"
        for i, (s, e) in enumerate(free_windows[:60])
    ) or "  (No free windows found inside the configured working hours!)"

    busy_text = "\n".join(
        f"  - BUSY: {ev.get('summary', 'Busy Event')} | {ev.get('start')} -> {ev.get('end')}"
        for ev in existing_events[:50]
        if not ev.get("allDay") and str(ev.get("id") or "") not in rescheduled_gcal_ids
    ) or "  (No conflicting Google Calendar events in this window.)"

    pending_tasks = [t for t in tasks_input if not t.get("completed")]
    tasks_json = json.dumps(pending_tasks, indent=2) if pending_tasks else "[]"

    mode_banner = (
        "RESCHEDULE MODE: The user has unfinished/overdue tasks that were missed or carried over. "
        "Prioritize urgent/overdue items into the earliest high-focus conflict-free slots starting from current time."
        if is_reschedule
        else "OPTIMIZATION MODE: Understand the user's natural language prompt and task queue, infer missing durations/priorities/deadlines, and construct an optimized conflict-free timetable."
    )

    system_instruction = (
        "You are Ayron Smart Scheduler, an expert AI time-management and calendar optimization engine powered by Gemini.\n"
        f"{mode_banner}\n\n"
        "CRITICAL SCHEDULING RULES:\n"
        "1. Every `scheduled_blocks` entry MUST start and end strictly inside ONE of the provided Conflict-Free Available Windows.\n"
        f"2. Leave at least {buffer_minutes} minutes buffer between consecutive scheduled blocks.\n"
        f"3. Split long tasks (> {max_block_minutes} mins) into focused sessions (up to {max_block_minutes} mins each) when appropriate.\n"
        "4. Schedule CRITICAL and HIGH priority tasks with imminent deadlines earlier and during peak focus hours (morning/early afternoon unless the user specifies evening).\n"
        "5. Never overlap two scheduled blocks or overlap any BUSY Google Calendar event.\n"
        "6. Keep existing `task_id` values intact for tasks supplied in the Existing Pending Task Queue.\n"
        "7. Use exact ISO-8601 timestamps with the user's timezone offset matching the Available Windows."
    )

    user_payload = (
        f"Current Local Time: {now_dt.isoformat()} ({timezone_name})\n"
        f"Planning Horizon: {horizon.upper()} ({horizon_days} day(s) starting {start_date.isoformat()})\n"
        f"Working Hours: {work_start} to {work_end} | Break Window: {break_start or 'None'} - {break_end or 'None'}\n"
        f"Transition Buffer: {buffer_minutes} mins | Max Single Focus Session: {max_block_minutes} mins\n\n"
        f"=== USER NATURAL-LANGUAGE PROMPT ===\n{prompt_text.strip() or '(Schedule the pending task queue optimally.)'}\n\n"
        f"=== EXISTING PENDING TASK QUEUE (JSON) ===\n{tasks_json}\n\n"
        f"=== EXISTING GOOGLE CALENDAR BUSY EVENTS (AVOID CONFLICTS) ===\n{busy_text}\n\n"
        f"=== CONFLICT-FREE AVAILABLE WINDOWS (PLACE BLOCKS STRICTLY INSIDE THESE) ===\n{windows_text}\n"
    )

    gemini_plan, model_used = invoke_gemini_structured(
        api_key=api_key,
        system_instruction=system_instruction,
        user_prompt=user_payload,
        schema_model=GeminiTimetablePlanSchema,
        preferred_model=preferred_model,
    )

    verified = validate_and_repair_schedule(
        gemini_plan=gemini_plan,
        input_tasks=pending_tasks,
        free_windows=free_windows,
        buffer_minutes=buffer_minutes,
        max_block_minutes=max_block_minutes,
        tz=tz,
    )

    return {
        **verified,
        "modelUsed": model_used,
        "horizon": horizon,
        "horizonDays": horizon_days,
        "startDate": start_date.isoformat(),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "freeWindowsCount": len(free_windows),
        "conflictsAvoidedCount": sum(
            1 for ev in existing_events
            if not ev.get("allDay") and str(ev.get("id") or "") not in rescheduled_gcal_ids
        ),
    }


def parse_tasks_from_prompt(
    *,
    api_key: str,
    prompt_text: str,
    utc_offset_minutes: int,
    timezone_name: str,
    preferred_model: Optional[str] = None,
) -> Dict[str, Any]:
    tz = build_tz(utc_offset_minutes)
    now_dt = datetime.now(tz)

    system_instruction = (
        "You extract actionable tasks, realistic durations (in minutes), priorities, deadlines, "
        "and time-of-day preferences from natural language scheduling requests. "
        "Resolve relative dates like 'tomorrow 5pm' or 'by Friday' against Current Local Time."
    )
    user_payload = (
        f"Current Local Time: {now_dt.isoformat()} ({timezone_name}, {now_dt.strftime('%A')})\n\n"
        f"User Prompt:\n{prompt_text.strip()}"
    )
    parsed, model_used = invoke_gemini_structured(
        api_key=api_key,
        system_instruction=system_instruction,
        user_prompt=user_payload,
        schema_model=TaskParseOnlySchema,
        preferred_model=preferred_model,
    )
    tasks = [
        {
            "id": f"task-{uuid.uuid4().hex[:8]}",
            "title": t.title.strip(),
            "priority": t.priority,
            "estimatedMinutes": max(15, min(960, int(round(t.estimated_minutes / 5) * 5))),
            "deadlineIso": t.deadline_iso,
            "category": t.category,
            "preferredWindow": t.preferred_window,
            "splittable": t.splittable,
            "notes": t.notes,
            "completed": False,
        }
        for t in parsed.tasks
    ]
    return {
        "tasks": tasks,
        "inferredHorizon": parsed.inferred_horizon,
        "inferredWorkStart": parsed.inferred_work_start,
        "inferredWorkEnd": parsed.inferred_work_end,
        "summary": parsed.summary,
        "modelUsed": model_used,
    }


# ============================================================================
# GOOGLE OAUTH 2.0 + TOKEN STORAGE + GOOGLE CALENDAR REST API V3
# ============================================================================

def _oauth_signing_secret() -> bytes:
    raw = (
        os.getenv("EMAIL_OTP_SECRET")
        or os.getenv("GOOGLE_CLIENT_SECRET")
        or os.getenv("FIREBASE_API_KEY")
        or "ayron-local-dev-oauth-state-secret"
    )
    return raw.encode("utf-8")


def server_google_oauth_configured() -> bool:
    return bool(
        (os.getenv("GOOGLE_CLIENT_ID") or "").strip()
        and (os.getenv("GOOGLE_CLIENT_SECRET") or "").strip()
    )


def get_google_redirect_uri(request_url_root: str) -> str:
    configured = (os.getenv("GOOGLE_REDIRECT_URI") or "").strip()
    if configured:
        return configured
    root = request_url_root.rstrip("/")
    return f"{root}/api/calendar/oauth/callback"


def create_oauth_state_token(uid: str) -> Tuple[str, str]:
    """Creates a signed CSRF-safe OAuth state token + PKCE code_verifier."""
    code_verifier = secrets.token_urlsafe(48)
    payload_obj = {
        "uid": uid,
        "iat": int(datetime.now(timezone.utc).timestamp()),
        "nonce": secrets.token_urlsafe(12),
        "cv": code_verifier,
    }
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload_obj).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_oauth_signing_secret(), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{sig}", code_verifier


def verify_oauth_state_token(state: str, max_age_seconds: int = 900) -> Dict[str, Any]:
    if not state or "." not in state:
        raise ValueError("Invalid OAuth state parameter.")
    payload_b64, sig = state.rsplit(".", 1)
    expected_sig = hmac.new(_oauth_signing_secret(), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise ValueError("OAuth state signature verification failed.")
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
    now_ts = int(datetime.now(timezone.utc).timestamp())
    if now_ts - int(data.get("iat", 0)) > max_age_seconds:
        raise ValueError("OAuth authorization session expired. Please try connecting again.")
    return data


def build_google_oauth_authorize_url(uid: str, redirect_uri: str) -> str:
    state_token, code_verifier = create_oauth_state_token(uid)
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    code_challenge = base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")
    params = {
        "client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(GOOGLE_CALENDAR_SCOPES),
        "access_type": "offline",
        "include_granted_scopes": "true",
        "prompt": "consent",
        "state": state_token,
        "code_challenge": code_challenge,
        "code_challenge_method": "S256",
    }
    return f"{GOOGLE_AUTH_ENDPOINT}?{urlencode(params)}"


def exchange_oauth_code_for_tokens(code: str, code_verifier: str, redirect_uri: str) -> Dict[str, Any]:
    resp = requests.post(
        GOOGLE_TOKEN_ENDPOINT,
        data={
            "client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
            "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
            "code": code,
            "code_verifier": code_verifier,
            "grant_type": "authorization_code",
            "redirect_uri": redirect_uri,
        },
        timeout=15,
    )
    resp.raise_for_status()
    token_data = resp.json()
    expires_in = int(token_data.get("expires_in", 3500))
    token_data["expires_at"] = int(datetime.now(timezone.utc).timestamp()) + expires_in - 60

    # Fetch connected Google Calendar email
    access_token = token_data.get("access_token")
    if access_token:
        try:
            u_resp = requests.get(
                GOOGLE_USERINFO_ENDPOINT,
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=10,
            )
            if u_resp.ok:
                token_data["calendar_email"] = u_resp.json().get("email")
        except requests.RequestException:
            pass
    return token_data


def _read_local_token_store() -> Dict[str, Any]:
    if not LOCAL_TOKEN_CACHE_FILE.exists():
        return {}
    try:
        return json.loads(LOCAL_TOKEN_CACHE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _write_local_token_store(store: Dict[str, Any]) -> None:
    try:
        LOCAL_TOKEN_CACHE_FILE.write_text(json.dumps(store, indent=2), encoding="utf-8")
    except Exception:
        logger.debug("Local token cache write skipped (read-only filesystem).")


def save_user_calendar_tokens(uid: str, token_data: Dict[str, Any], firestore_getter=None) -> None:
    record = {
        "access_token": token_data.get("access_token"),
        "refresh_token": token_data.get("refresh_token"),
        "expires_at": token_data.get("expires_at"),
        "scope": token_data.get("scope", ""),
        "calendar_email": token_data.get("calendar_email"),
        "updated_at": int(datetime.now(timezone.utc).timestamp()),
    }
    if firestore_getter:
        try:
            db = firestore_getter()
            doc_ref = db.collection("googleCalendarTokens").document(uid)
            existing = doc_ref.get()
            if existing.exists and not record.get("refresh_token"):
                prev = existing.to_dict() or {}
                record["refresh_token"] = prev.get("refresh_token")
                if not record.get("calendar_email"):
                    record["calendar_email"] = prev.get("calendar_email")
            doc_ref.set(record, merge=True)
        except Exception:
            logger.debug("Firestore token save unavailable; falling back to local cache.")

    store = _read_local_token_store()
    prev_local = store.get(uid, {})
    if not record.get("refresh_token") and prev_local.get("refresh_token"):
        record["refresh_token"] = prev_local.get("refresh_token")
    if not record.get("calendar_email") and prev_local.get("calendar_email"):
        record["calendar_email"] = prev_local.get("calendar_email")
    store[uid] = record
    _write_local_token_store(store)


def load_user_calendar_tokens(uid: str, firestore_getter=None) -> Optional[Dict[str, Any]]:
    if firestore_getter:
        try:
            db = firestore_getter()
            snap = db.collection("googleCalendarTokens").document(uid).get()
            if snap.exists:
                return snap.to_dict()
        except Exception:
            pass
    store = _read_local_token_store()
    return store.get(uid)


def clear_user_calendar_tokens(uid: str, firestore_getter=None) -> None:
    existing = load_user_calendar_tokens(uid, firestore_getter)
    revoke_token = (existing or {}).get("refresh_token") or (existing or {}).get("access_token")
    if revoke_token:
        try:
            requests.post(
                GOOGLE_REVOKE_ENDPOINT,
                params={"token": revoke_token},
                timeout=6,
            )
        except requests.RequestException:
            pass
    if firestore_getter:
        try:
            db = firestore_getter()
            db.collection("googleCalendarTokens").document(uid).delete()
        except Exception:
            pass
    store = _read_local_token_store()
    if uid in store:
        del store[uid]
        _write_local_token_store(store)


def resolve_valid_google_access_token(
    uid: str,
    header_access_token: Optional[str] = None,
    firestore_getter=None,
) -> Optional[str]:
    """
    Resolves a valid Google Calendar OAuth 2.0 Bearer access token:
    1) Uses explicit client OAuth token (from Firebase Google Sign-In Calendar popup) if supplied.
    2) Otherwise loads server-stored OAuth tokens and transparently refreshes if expired.
    """
    if header_access_token and header_access_token.strip():
        return header_access_token.strip()

    stored = load_user_calendar_tokens(uid, firestore_getter)
    if not stored:
        return None

    now_ts = int(datetime.now(timezone.utc).timestamp())
    access_token = stored.get("access_token")
    expires_at = int(stored.get("expires_at") or 0)

    if access_token and expires_at > now_ts:
        return access_token

    refresh_token = stored.get("refresh_token")
    if refresh_token and server_google_oauth_configured():
        try:
            resp = requests.post(
                GOOGLE_TOKEN_ENDPOINT,
                data={
                    "client_id": os.getenv("GOOGLE_CLIENT_ID", "").strip(),
                    "client_secret": os.getenv("GOOGLE_CLIENT_SECRET", "").strip(),
                    "refresh_token": refresh_token,
                    "grant_type": "refresh_token",
                },
                timeout=12,
            )
            resp.raise_for_status()
            refreshed = resp.json()
            new_token = refreshed.get("access_token")
            if new_token:
                stored["access_token"] = new_token
                stored["expires_at"] = now_ts + int(refreshed.get("expires_in", 3500)) - 60
                save_user_calendar_tokens(uid, stored, firestore_getter)
                return new_token
        except requests.RequestException as exc:
            logger.warning("Could not refresh Google Calendar OAuth token: %s", exc)

    return None


# ============================================================================
# GOOGLE CALENDAR API V3 OPERATIONS
# ============================================================================

def fetch_google_calendar_events(
    *,
    access_token: str,
    time_min_iso: str,
    time_max_iso: str,
    timezone_name: str = "UTC",
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """Fetches primary Google Calendar events in [time_min_iso, time_max_iso]."""
    headers = {"Authorization": f"Bearer {access_token}"}
    resp = requests.get(
        f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events",
        headers=headers,
        params={
            "timeMin": time_min_iso,
            "timeMax": time_max_iso,
            "singleEvents": "true",
            "orderBy": "startTime",
            "maxResults": 250,
            "timeZone": timezone_name,
        },
        timeout=15,
    )
    if resp.status_code == 401:
        raise PermissionError("Google Calendar session expired. Reconnect Google Calendar.")
    if resp.status_code == 403:
        detail = ""
        try:
            detail = resp.json().get("error", {}).get("message", "")
        except Exception:
            pass
        raise PermissionError(
            f"Google Calendar API access denied. Enable the Google Calendar API in Google Cloud Console and grant calendar permission. {detail}".strip()
        )
    resp.raise_for_status()
    payload = resp.json()

    normalized: List[Dict[str, Any]] = []
    for item in payload.get("items", []):
        if item.get("status") == "cancelled":
            continue
        start_obj = item.get("start") or {}
        end_obj = item.get("end") or {}
        is_all_day = "date" in start_obj and "dateTime" not in start_obj
        priv_props = (item.get("extendedProperties") or {}).get("private") or {}
        is_ayron = priv_props.get("ayronSmartScheduler") == "true"

        normalized.append({
            "id": item.get("id"),
            "summary": item.get("summary") or "(Untitled Event)",
            "description": item.get("description") or "",
            "start": start_obj.get("dateTime") or start_obj.get("date"),
            "end": end_obj.get("dateTime") or end_obj.get("date"),
            "allDay": is_all_day,
            "transparency": item.get("transparency", "opaque"),
            "htmlLink": item.get("htmlLink"),
            "isAyronTask": is_ayron,
            "ayronTaskId": priv_props.get("ayronTaskId"),
            "ayronPriority": priv_props.get("ayronPriority"),
            "ayronDeadline": priv_props.get("ayronDeadline"),
            "ayronCompleted": priv_props.get("ayronCompleted") == "true",
            "ayronRescheduleCount": int(priv_props.get("ayronRescheduleCount") or 0),
        })

    calendar_meta = {
        "summary": payload.get("summary") or "Primary Calendar",
        "timeZone": payload.get("timeZone") or timezone_name,
    }
    return normalized, calendar_meta


def sync_blocks_to_google_calendar(
    *,
    access_token: str,
    blocks: List[Dict[str, Any]],
    timezone_name: str = "UTC",
) -> Dict[str, Any]:
    """
    Creates or updates scheduled timetable blocks on the user's primary Google Calendar.
    Uses `extendedProperties.private` so Ayron can track completion & auto-reschedule
    unfinished tasks without duplicating events.
    """
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    synced: List[Dict[str, Any]] = []
    errors: List[str] = []

    for blk in blocks:
        title_base = str(blk.get("title") or "Scheduled Task").strip()
        part_label = blk.get("partLabel")
        completed = bool(blk.get("completed", False))
        reschedule_count = int(blk.get("rescheduleCount") or 0)

        display_summary = f"{'✅ ' if completed else '⚡ '}{title_base}"
        if part_label:
            display_summary += f" ({part_label})"

        priority = str(blk.get("priority") or "medium").lower()
        deadline_iso = blk.get("deadlineIso") or ""
        reasoning = blk.get("reasoning") or ""

        desc_lines = [
            "Scheduled by Ayron AI Smart Scheduler (Gemini + Google Calendar)",
            f"Priority: {priority.upper()} | Category: {blk.get('category', 'DEEP_WORK')}",
        ]
        if deadline_iso:
            desc_lines.append(f"Deadline: {deadline_iso}")
        if reschedule_count > 0:
            desc_lines.append(f"Auto-Rescheduled: {reschedule_count} time(s)")
        if reasoning:
            desc_lines.append(f"\nAI Placement Rationale:\n{reasoning}")

        event_body = {
            "summary": display_summary,
            "description": "\n".join(desc_lines),
            "start": {
                "dateTime": blk["startIso"],
                "timeZone": timezone_name,
            },
            "end": {
                "dateTime": blk["endIso"],
                "timeZone": timezone_name,
            },
            "colorId": PRIORITY_GCAL_COLOR.get(priority, "9"),
            "reminders": {
                "useDefault": False,
                "overrides": [{"method": "popup", "minutes": 10}],
            },
            "extendedProperties": {
                "private": {
                    "ayronSmartScheduler": "true",
                    "ayronTaskId": str(blk.get("taskId") or ""),
                    "ayronBlockId": str(blk.get("blockId") or ""),
                    "ayronPriority": priority,
                    "ayronCategory": str(blk.get("category") or "DEEP_WORK"),
                    "ayronDeadline": str(deadline_iso),
                    "ayronCompleted": "true" if completed else "false",
                    "ayronRescheduleCount": str(reschedule_count),
                }
            },
        }

        existing_event_id = blk.get("googleEventId")
        try:
            if existing_event_id:
                resp = requests.patch(
                    f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events/{existing_event_id}",
                    headers=headers,
                    json=event_body,
                    timeout=12,
                )
                if resp.status_code == 404:
                    existing_event_id = None
                else:
                    resp.raise_for_status()
                    ev_json = resp.json()
                    synced.append({
                        **blk,
                        "googleEventId": ev_json.get("id"),
                        "htmlLink": ev_json.get("htmlLink"),
                        "syncAction": "updated",
                    })
                    continue

            resp = requests.post(
                f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events",
                headers=headers,
                json=event_body,
                timeout=12,
            )
            if resp.status_code in (401, 403):
                raise PermissionError(
                    "Google Calendar write permission required. Reconnect Google Calendar with write access."
                )
            resp.raise_for_status()
            ev_json = resp.json()
            synced.append({
                **blk,
                "googleEventId": ev_json.get("id"),
                "htmlLink": ev_json.get("htmlLink"),
                "syncAction": "created",
            })
        except PermissionError:
            raise
        except requests.RequestException as exc:
            logger.warning("Failed syncing block %s to Google Calendar: %s", title_base, exc)
            errors.append(f'Could not sync "{title_base}": {exc}')

    return {"syncedBlocks": synced, "errors": errors}


def update_google_calendar_task_completion(
    *,
    access_token: str,
    event_id: str,
    completed: bool,
) -> Dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    get_resp = requests.get(
        f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events/{event_id}",
        headers=headers,
        timeout=10,
    )
    get_resp.raise_for_status()
    ev = get_resp.json()
    raw_summary = str(ev.get("summary") or "Task")
    stripped = raw_summary.lstrip("✅⚡ ").strip()
    new_summary = f"{'✅' if completed else '⚡'} {stripped}"

    priv = dict(((ev.get("extendedProperties") or {}).get("private") or {}))
    priv["ayronSmartScheduler"] = "true"
    priv["ayronCompleted"] = "true" if completed else "false"

    patch_resp = requests.patch(
        f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events/{event_id}",
        headers=headers,
        json={
            "summary": new_summary,
            "colorId": "10" if completed else PRIORITY_GCAL_COLOR.get(priv.get("ayronPriority", "medium"), "9"),
            "extendedProperties": {"private": priv},
        },
        timeout=10,
    )
    patch_resp.raise_for_status()
    updated = patch_resp.json()
    return {
        "id": updated.get("id"),
        "summary": updated.get("summary"),
        "completed": completed,
        "htmlLink": updated.get("htmlLink"),
    }


def delete_google_calendar_event(*, access_token: str, event_id: str) -> None:
    resp = requests.delete(
        f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events/{event_id}",
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10,
    )
    if resp.status_code not in (200, 204, 404, 410):
        resp.raise_for_status()


# ============================================================================
# MULTIMODAL HOME & BUILD CONVERSATIONAL + IMAGE TIMETABLE AGENT
# ============================================================================

BYDAY_TO_PY_WEEKDAY = {
    "MO": 0,
    "TU": 1,
    "WE": 2,
    "TH": 3,
    "FR": 4,
    "SA": 5,
    "SU": 6,
}
PY_WEEKDAY_TO_BYDAY = {v: k for k, v in BYDAY_TO_PY_WEEKDAY.items()}


class HomeCalendarEventItemSchema(BaseModel):
    title: str = Field(
        description="Event, quiz, exam, meeting, or college class title (include course code if shown, e.g. 'DSA Quiz' or 'CSE2001 Data Structures')."
    )
    location: Optional[str] = Field(
        default=None,
        description="Optional room number, building, or venue extracted from prompt or timetable image (e.g. 'AB1-304'), else null."
    )
    description: str = Field(
        description="Short helpful note (faculty name, slot code, topic, or preparation note if any)."
    )
    start_iso: str = Field(
        description="ISO-8601 start datetime in user's local timezone (for weekly recurring classes, use the upcoming occurrence of that weekday)."
    )
    end_iso: str = Field(
        description="ISO-8601 end datetime in user's local timezone."
    )
    reminder_minutes: int = Field(
        description="Popup notification lead time in minutes before start_iso (e.g. 5 if user says 'before 5 min' / '5 min before', otherwise 10 for classes/meetings or 30 for exams)."
    )
    is_recurring_weekly: bool = Field(
        description="True ONLY for weekly repeating routines/college class timetables (e.g. every Monday 8-9 AM). False for specific single-date events like '7th Dec DSA Quiz'."
    )
    recurrence_byday: List[Literal["MO", "TU", "WE", "TH", "FR", "SA", "SU"]] = Field(
        description="2-letter weekday codes when is_recurring_weekly is True (e.g. ['MO'] or ['MO', 'WE', 'FR']); empty list [] for one-time events."
    )
    recurrence_until_date: Optional[str] = Field(
        default=None,
        description="Optional YYYY-MM-DD end date if user specifies when a recurring routine ends (e.g. 'until April 30'), else null."
    )
    priority: Literal["critical", "high", "medium", "low"] = Field(
        description="Priority for color coding ('critical' for exams/quizzes/deadlines, 'medium' or 'high' for classes/meetings)."
    )


class HomeAgentActionSchema(BaseModel):
    intent: Literal[
        "schedule_calendar",
        "query_calendar",
        "reschedule_unfinished",
        "general_answer",
    ] = Field(
        description=(
            "'schedule_calendar' when adding fixed events, quizzes, meetings, tasks, or an uploaded timetable/routine image to Google Calendar; "
            "'query_calendar' when asking what is on the user's calendar/schedule; "
            "'reschedule_unfinished' when asking to move/reschedule missed or unfinished tasks; "
            "'general_answer' ONLY when the message/image has nothing to do with scheduling, timetables, routines, or calendar."
        )
    )
    assistant_reply: str = Field(
        description="Friendly, concise Markdown response explaining what was understood, extracted, or answered."
    )
    fixed_or_recurring_events: List[HomeCalendarEventItemSchema] = Field(
        description="All fixed-time events, quizzes, appointments, or weekly college timetable class slots extracted from the user's text and/or uploaded image(s)."
    )
    flexible_tasks: List[ExtractedTaskSchema] = Field(
        description="Tasks that need time allocated automatically into free slots because no exact clock start time was specified (empty list if all items have fixed times)."
    )


def invoke_gemini_multimodal_structured(
    *,
    api_key: str,
    system_instruction: str,
    text_prompt: str,
    images: List[Dict[str, str]],
    schema_model: type[BaseModel],
    preferred_model: Optional[str] = None,
) -> Tuple[BaseModel, str]:
    """
    Calls `client.interactions.create` with text + 0..N inline base64 images
    and validates the structured JSON output against `schema_model`.
    """
    client = genai.Client(
        api_key=api_key,
        http_options={"retry_options": {"attempts": 1}},
    )
    candidates = get_gemini_model_candidates(preferred_model)
    json_schema = schema_model.model_json_schema()

    input_items: List[Dict[str, Any]] = [{"type": "text", "text": text_prompt}]
    for img in images[:4]:
        raw_b64 = str(img.get("data") or "").strip()
        mime_type = str(img.get("mimeType") or "image/jpeg").strip()
        if raw_b64.startswith("data:") and "," in raw_b64:
            header, raw_b64 = raw_b64.split(",", 1)
            if ":" in header and ";" in header:
                mime_type = header.split(":", 1)[1].split(";", 1)[0]
        if raw_b64:
            input_items.append({
                "type": "image",
                "data": raw_b64,
                "mime_type": mime_type,
            })

    last_error: Optional[Exception] = None
    for model_name in candidates:
        try:
            interaction = client.interactions.create(
                model=model_name,
                system_instruction=system_instruction,
                input=input_items if len(input_items) > 1 else text_prompt,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": json_schema,
                },
                store=False,
                timeout=45.0,
            )
            raw_text = (interaction.output_text or "").strip()
            if not raw_text:
                raise ValueError(f"Model {model_name} returned empty multimodal output.")
            return schema_model.model_validate_json(raw_text), model_name
        except Exception as exc:
            last_error = exc
            err_msg = str(exc).lower()
            if "api_key_invalid" in err_msg or "api key not valid" in err_msg or "401" in err_msg:
                raise RuntimeError(
                    "Invalid Gemini API key. Check your key at https://aistudio.google.com/api-keys."
                ) from exc
            logger.warning("Multimodal Gemini model %s failed (%s); trying fallback.", model_name, exc)

    ha_multi = _fallback_structured_via_configured_provider(
        system_instruction=system_instruction,
        user_prompt=text_prompt,
        schema_model=schema_model,
        images=images,
    )
    if ha_multi is not None:
        return ha_multi

    raise RuntimeError(f"Gemini multimodal request failed: {last_error}")


def _align_recurring_start_to_byday(
    start_dt: datetime,
    end_dt: datetime,
    byday_codes: List[str],
    now_dt: datetime,
) -> Tuple[datetime, datetime, List[str]]:
    """
    Ensures a weekly recurring event's first `start_dt` falls on the earliest
    upcoming weekday in `byday_codes` so Google Calendar RRULE aligns cleanly.
    """
    valid_codes = [c for c in byday_codes if c in BYDAY_TO_PY_WEEKDAY]
    if not valid_codes:
        valid_codes = [PY_WEEKDAY_TO_BYDAY[start_dt.weekday()]]

    duration = end_dt - start_dt
    if duration <= timedelta(minutes=5):
        duration = timedelta(minutes=50)

    target_weekdays = {BYDAY_TO_PY_WEEKDAY[c] for c in valid_codes}
    base_date = now_dt.date()
    for offset in range(0, 8):
        cand_date = base_date + timedelta(days=offset)
        if cand_date.weekday() in target_weekdays:
            cand_start = datetime(
                cand_date.year,
                cand_date.month,
                cand_date.day,
                start_dt.hour,
                start_dt.minute,
                tzinfo=start_dt.tzinfo,
            )
            cand_end = cand_start + duration
            if cand_end > now_dt - timedelta(minutes=5):
                return cand_start, cand_end, valid_codes

    return start_dt, start_dt + duration, valid_codes


def normalize_home_fixed_events(
    items: List[HomeCalendarEventItemSchema],
    tz: timezone,
    now_dt: datetime,
) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    for item in items:
        s_dt = parse_iso_to_tz(item.start_iso, tz)
        e_dt = parse_iso_to_tz(item.end_iso, tz)
        if not s_dt:
            continue
        if not e_dt or e_dt <= s_dt:
            e_dt = s_dt + timedelta(minutes=60)

        byday = list(item.recurrence_byday or [])
        rrule_str: Optional[str] = None
        if item.is_recurring_weekly:
            s_dt, e_dt, byday = _align_recurring_start_to_byday(s_dt, e_dt, byday, now_dt)
            rrule_parts = ["RRULE:FREQ=WEEKLY", f"BYDAY={','.join(byday)}"]
            if item.recurrence_until_date:
                clean_until = item.recurrence_until_date.strip().replace("-", "")[:8]
                if len(clean_until) == 8 and clean_until.isdigit():
                    rrule_parts.append(f"UNTIL={clean_until}T235959Z")
            rrule_str = ";".join(rrule_parts)

        reminder_mins = max(0, min(10080, int(item.reminder_minutes if item.reminder_minutes is not None else 10)))
        dur_mins = max(5, int(round((e_dt - s_dt).total_seconds() / 60)))

        normalized.append({
            "blockId": f"home-{uuid.uuid4().hex[:8]}",
            "taskId": f"task-{uuid.uuid4().hex[:8]}",
            "title": item.title.strip(),
            "location": (item.location or "").strip() or None,
            "description": (item.description or "").strip(),
            "startIso": s_dt.isoformat(),
            "endIso": e_dt.isoformat(),
            "durationMinutes": dur_mins,
            "reminderMinutes": reminder_mins,
            "isRecurringWeekly": bool(item.is_recurring_weekly),
            "recurrenceByDay": byday,
            "recurrenceRrule": rrule_str,
            "priority": item.priority,
            "category": "STUDY" if item.is_recurring_weekly else "DEEP_WORK",
            "completed": False,
            "reasoning": (
                f"Weekly recurring routine ({', '.join(byday)}) · Reminder {reminder_mins}m before"
                if item.is_recurring_weekly
                else f"Scheduled for {s_dt.strftime('%a, %b %d · %I:%M %p')} · Reminder {reminder_mins}m before"
            ),
        })
    normalized.sort(key=lambda x: x["startIso"])
    return normalized


def sync_rich_events_to_google_calendar(
    *,
    access_token: str,
    events_to_create: List[Dict[str, Any]],
    timezone_name: str = "UTC",
) -> Dict[str, Any]:
    """
    Pushes one-time dated events, custom-reminder events (e.g. 5 min before),
    and weekly recurring college timetable classes (`RRULE:FREQ=WEEKLY;BYDAY=...`)
    directly to the user's primary Google Calendar.
    """
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    synced: List[Dict[str, Any]] = []
    errors: List[str] = []

    for ev in events_to_create:
        title = str(ev.get("title") or "Scheduled Event").strip()
        part_label = ev.get("partLabel")
        summary = f"{title}{f' ({part_label})' if part_label else ''}"
        priority = str(ev.get("priority") or "medium").lower()
        reminder_mins = int(ev.get("reminderMinutes") if ev.get("reminderMinutes") is not None else 10)
        rrule = ev.get("recurrenceRrule")

        desc_parts = []
        if ev.get("description"):
            desc_parts.append(str(ev["description"]))
        if ev.get("reasoning"):
            desc_parts.append(str(ev["reasoning"]))
        desc_parts.append("Added via Ayron Home & Build Smart Calendar Agent")

        body: Dict[str, Any] = {
            "summary": summary,
            "description": "\n\n".join(desc_parts),
            "start": {
                "dateTime": ev["startIso"],
                "timeZone": timezone_name,
            },
            "end": {
                "dateTime": ev["endIso"],
                "timeZone": timezone_name,
            },
            "colorId": PRIORITY_GCAL_COLOR.get(priority, "9"),
            "reminders": {
                "useDefault": False,
                "overrides": [{"method": "popup", "minutes": reminder_mins}],
            },
            "extendedProperties": {
                "private": {
                    "ayronSmartScheduler": "true",
                    "ayronTaskId": str(ev.get("taskId") or ""),
                    "ayronBlockId": str(ev.get("blockId") or ""),
                    "ayronPriority": priority,
                    "ayronCompleted": "false",
                }
            },
        }
        if ev.get("location"):
            body["location"] = ev["location"]
        if rrule:
            body["recurrence"] = [rrule]

        try:
            resp = requests.post(
                f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary/events",
                headers=headers,
                json=body,
                timeout=14,
            )
            if resp.status_code in (401, 403):
                raise PermissionError(
                    "Google Calendar write permission expired or missing. Reconnect Google Calendar."
                )
            resp.raise_for_status()
            created = resp.json()
            synced.append({
                **ev,
                "googleEventId": created.get("id"),
                "htmlLink": created.get("htmlLink"),
                "syncAction": "created",
            })
        except PermissionError:
            raise
        except requests.RequestException as exc:
            logger.warning("Failed creating Google Calendar event '%s': %s", title, exc)
            errors.append(f'Could not add "{title}": {exc}')

    return {"syncedEvents": synced, "errors": errors}


def run_home_build_agent(
    *,
    api_key: str,
    prompt_text: str,
    images: List[Dict[str, str]],
    existing_events: List[Dict[str, Any]],
    utc_offset_minutes: int,
    timezone_name: str,
    preferred_model: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Unified conversational + multimodal vision Calendar & Timetable engine for `Home & Build`.
    Handles:
    - Natural language events with exact dates/times & custom reminders (e.g. 'Monday 7th Dec 8-9am DSA quiz, 5 min before')
    - Uploaded college routine / class timetable grids (extracting every weekly class slot with RRULE:FREQ=WEEKLY)
    - Uploaded exam schedules, posters, or task lists
    - Flexible tasks auto-scheduled into conflict-free windows around existing Google Calendar events
    - Calendar lookups & general visual Q&A
    """
    tz = build_tz(utc_offset_minutes)
    now_dt = datetime.now(tz)

    # Build a handy upcoming 7-day date reference table so relative weekdays ('Monday', 'tomorrow') never drift
    upcoming_days_ref = "\n".join(
        f"  - {(now_dt.date() + timedelta(days=i)).strftime('%A, %b %d, %Y')} = {(now_dt.date() + timedelta(days=i)).isoformat()}"
        for i in range(10)
    )

    busy_preview = "\n".join(
        f"  - {ev.get('summary')} | {ev.get('start')} -> {ev.get('end')}"
        for ev in existing_events[:40]
        if not ev.get("allDay")
    ) or "  (No conflicting timed events currently loaded.)"

    system_instruction = (
        "You are Ayron, an AI Workspace & Smart Google Calendar Agent built into Home & Build.\n"
        "Analyze the user's message and any attached image(s) (such as a college class timetable, routine grid, exam schedule, or screenshot).\n\n"
        "EXTRACTION & SCHEDULING RULES:\n"
        "1. SPECIFIC DATED EVENTS / QUIZZES / MEETINGS:\n"
        "   - Example: 'monday i am having a dsa quiz from 8:00 am to 9:00 am add it before 5 min the schedule time 7th dec'\n"
        "   - Extract `start_iso` = '2026-12-07T08:00:00+05:30', `end_iso` = '2026-12-07T09:00:00+05:30', `reminder_minutes` = 5, `is_recurring_weekly` = false.\n"
        "   - Whenever the user mentions 'before X min', 'remind X mins before', or 'alert Xm prior', set `reminder_minutes` = X (default 10 if not mentioned).\n"
        "2. COLLEGE ROUTINE / WEEKLY CLASS TIMETABLE IMAGES OR TEXT:\n"
        "   - Carefully read EVERY day row/column and time slot header in an uploaded timetable image!\n"
        "   - Skip empty cells, 'LUNCH', or 'FREE' cells. Extract every actual lecture, tutorial, or lab class with its course title/code and room/venue (if visible).\n"
        "   - Set `is_recurring_weekly` = true and `recurrence_byday` to the matching 2-letter code(s) ('MO','TU','WE','TH','FR','SA','SU'). If the exact same course meets at the exact same start/end time on multiple days (e.g. Mon, Wed, Fri 09:00-09:50), you may combine them into one item with `recurrence_byday` = ['MO','WE','FR'], or emit one item per day.\n"
        "   - For weekly classes, set `start_iso` and `end_iso` on the upcoming date for that weekday using the user's timezone offset.\n"
        "3. FLEXIBLE TASKS WITHOUT A FIXED START CLOCK TIME:\n"
        "   - Put tasks like 'study 2 hours for DSA quiz' or 'finish assignment in 90 mins tomorrow' into `flexible_tasks` so Ayron's conflict-free optimizer places them around busy events.\n"
        "4. GENERAL VISUAL / CHAT QUESTIONS:\n"
        "   - Only choose `intent` = 'general_answer' if the user is NOT asking to add/check/schedule/analyze events, routines, timetables, or tasks."
    )

    effective_text = prompt_text.strip() or (
        "Analyze the attached timetable/schedule image completely, extract every class or event with accurate days and times, and prepare them for my Google Calendar."
        if images
        else "Help me with my schedule."
    )

    user_payload = (
        f"Current Local Time: {now_dt.isoformat()} ({timezone_name}, {now_dt.strftime('%A')})\n"
        f"Upcoming Date Reference:\n{upcoming_days_ref}\n\n"
        f"Existing Google Calendar Events (Next 7 Days):\n{busy_preview}\n\n"
        f"User Request:\n{effective_text}"
    )

    parsed_action, model_used = invoke_gemini_multimodal_structured(
        api_key=api_key,
        system_instruction=system_instruction,
        text_prompt=user_payload,
        images=images,
        schema_model=HomeAgentActionSchema,
        preferred_model=preferred_model,
    )

    fixed_events = normalize_home_fixed_events(parsed_action.fixed_or_recurring_events, tz, now_dt)

    # Check if any fixed event overlaps an existing Google Calendar event
    conflict_notes: List[str] = []
    for fe in fixed_events:
        fs = parse_iso_to_tz(fe["startIso"], tz)
        fe_end = parse_iso_to_tz(fe["endIso"], tz)
        if not fs or not fe_end:
            continue
        for existing in existing_events:
            if existing.get("allDay") or existing.get("transparency") == "transparent":
                continue
            es = parse_iso_to_tz(existing.get("start"), tz)
            ee = parse_iso_to_tz(existing.get("end"), tz)
            if es and ee and fs < ee and fe_end > es:
                fe["conflictWith"] = existing.get("summary")
                conflict_notes.append(
                    f'"{fe["title"]}" overlaps existing Google Calendar event "{existing.get("summary")}".'
                )
                break

    # If Gemini also extracted flexible tasks, auto-pack them into conflict-free slots around BOTH existing events and fixed_events!
    optimized_flex_blocks: List[Dict[str, Any]] = []
    if parsed_action.flexible_tasks:
        combined_busy = list(existing_events) + [
            {
                "id": fe["blockId"],
                "summary": fe["title"],
                "start": fe["startIso"],
                "end": fe["endIso"],
                "allDay": False,
            }
            for fe in fixed_events
        ]
        free_windows = compute_free_windows(
            start_date=now_dt.date(),
            horizon_days=7,
            work_start="08:00",
            work_end="21:30",
            break_start="13:00",
            break_end="14:00",
            buffer_minutes=10,
            existing_events=combined_busy,
            tz=tz,
            now_dt=now_dt,
        )
        synth_plan = GeminiTimetablePlanSchema(
            extracted_tasks=parsed_action.flexible_tasks,
            scheduled_blocks=[],
            unscheduled_tasks=[],
            strategy_summary=parsed_action.assistant_reply,
            warnings=[],
        )
        packed = validate_and_repair_schedule(
            gemini_plan=synth_plan,
            input_tasks=[],
            free_windows=free_windows,
            buffer_minutes=10,
            max_block_minutes=90,
            tz=tz,
        )
        for blk in packed["scheduledBlocks"]:
            blk["reminderMinutes"] = 10
            blk["isRecurringWeekly"] = False
            blk["recurrenceByDay"] = []
            blk["recurrenceRrule"] = None
            optimized_flex_blocks.append(blk)
        conflict_notes.extend(packed.get("warnings") or [])

    all_prepared_events = fixed_events + optimized_flex_blocks
    all_prepared_events.sort(key=lambda item: item["startIso"])

    return {
        "intent": parsed_action.intent,
        "reply": parsed_action.assistant_reply,
        "preparedEvents": all_prepared_events,
        "warnings": conflict_notes,
        "modelUsed": model_used,
    }

