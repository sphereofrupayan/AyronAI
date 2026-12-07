"""
Persistent Chat History, Cross-Conversation Context Retrieval & ChatGPT Engine.

Provides:
1. Per-user persistent chat sessions & long-term user memory stored in
   Firebase Cloud Firestore (`ayronChatMemory/{uid}`) with a thread-safe local
   JSON fallback (`.chat_history.local.json`).
2. Cross-session & deep-history relevance retrieval (keyword + phrase + recency
   scoring alongside persistent user facts and recent conversation summaries)
   so new prompts retain context from previous conversations.
3. OpenAI ChatGPT (`https://api.openai.com/v1/chat/completions`) integration
   maintaining continuous multi-turn sessions, with automatic seamless fallback
   to Groq (`openai/gpt-oss-120b`) if OpenAI credentials are unavailable or
   rate-limited.
"""

from __future__ import annotations

import logging
import math
import os
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Any, Callable, Dict, List, Optional, Tuple

import requests

logger = logging.getLogger(__name__)

CHAT_MEMORY_COLLECTION = "ayronChatMemory"
MAX_SESSIONS = 30
MAX_MESSAGES_PER_SESSION = 60
MAX_STORED_MSG_CHARS = 4000
MAX_ACTIVE_CONTEXT_TURNS = 24
MAX_USER_FACTS = 40

LOCAL_CHAT_CACHE_FILE = (
    Path("/tmp/.chat_history.local.json")
    if os.getenv("VERCEL")
    else Path(__file__).parent / ".chat_history.local.json"
)
_local_store_lock = Lock()

STOPWORDS = {
    "a", "about", "above", "after", "again", "against", "all", "am", "an", "and",
    "any", "are", "aren", "as", "at", "be", "because", "been", "before", "being",
    "below", "between", "both", "but", "by", "can", "could", "did", "do", "does",
    "doing", "don", "down", "during", "each", "few", "for", "from", "further",
    "had", "has", "have", "having", "he", "her", "here", "hers", "herself", "him",
    "himself", "his", "how", "i", "if", "in", "into", "is", "isn", "it", "its",
    "itself", "just", "me", "more", "most", "my", "myself", "no", "nor", "not",
    "now", "of", "off", "on", "once", "only", "or", "other", "our", "ours",
    "ourselves", "out", "over", "own", "please", "same", "she", "should", "so",
    "some", "such", "tell", "than", "that", "the", "their", "theirs", "them",
    "themselves", "then", "there", "these", "they", "this", "those", "through",
    "to", "too", "under", "until", "up", "use", "very", "want", "was", "we",
    "were", "what", "when", "where", "which", "while", "who", "whom", "why",
    "will", "with", "would", "you", "your", "yours", "yourself", "yourselves",
}

FACT_PATTERNS = [
    re.compile(r"\b(?:my name is|call me|i am called)\s+([A-Za-z][A-Za-z\s.'-]{1,45})", re.I),
    re.compile(r"\b(?:i am|i'm)\s+(?:a|an)\s+([^.!?\n]{3,90})", re.I),
    re.compile(r"\b(?:i study|i'm studying|i am studying|my major is|my branch is|my college is)\s+([^.!?\n]{3,100})", re.I),
    re.compile(r"\b(?:i work on|i'm working on|i am working on|i'm building|i am building|my project is)\s+([^.!?\n]{3,120})", re.I),
    re.compile(r"\b(?:i prefer|my preference is|always use|please remember(?:\s+that)?|remember that)\s+([^.!?\n]{3,130})", re.I),
    re.compile(r"\b(?:my exam|my interview|my deadline|my goal)\s+(?:is|on|for)\s+([^.!?\n]{3,110})", re.I),
    re.compile(r"\b(?:i live in|i'm from|i am from|based in)\s+([A-Za-z][A-Za-z\s,.'-]{2,60})", re.I),
]


def _now_ms() -> int:
    return int(datetime.now(timezone.utc).timestamp() * 1000)


def generate_session_id() -> str:
    return f"chat-{int(datetime.now(timezone.utc).timestamp())}-{secrets.token_hex(4)}"


def derive_session_title(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return "Conversation"
    return cleaned if len(cleaned) <= 56 else f"{cleaned[:54].rstrip()}…"


def _default_store() -> Dict[str, Any]:
    return {
        "activeSessionId": None,
        "awaitingNewChat": False,
        "sessions": [],
        "userFacts": [],
        "updatedAt": _now_ms(),
    }


def _sanitize_store(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        return _default_store()

    raw_sessions = raw.get("sessions") if isinstance(raw.get("sessions"), list) else []
    clean_sessions: List[Dict[str, Any]] = []
    for s in raw_sessions[:MAX_SESSIONS]:
        if not isinstance(s, dict) or not s.get("id"):
            continue
        sid = str(s["id"])[:80]
        raw_msgs = s.get("messages") if isinstance(s.get("messages"), list) else []
        clean_msgs: List[Dict[str, Any]] = []
        for m in raw_msgs[-MAX_MESSAGES_PER_SESSION:]:
            if not isinstance(m, dict):
                continue
            role = m.get("role")
            content = str(m.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                entry: Dict[str, Any] = {
                    "role": role,
                    "content": content[:MAX_STORED_MSG_CHARS],
                    "ts": int(m.get("ts") or _now_ms()),
                }
                if m.get("provider"):
                    entry["provider"] = str(m["provider"])[:32]
                clean_msgs.append(entry)

        clean_sessions.append({
            "id": sid,
            "title": str(s.get("title") or (derive_session_title(clean_msgs[0]["content"]) if clean_msgs else "Conversation"))[:80],
            "createdAt": int(s.get("createdAt") or _now_ms()),
            "updatedAt": int(s.get("updatedAt") or _now_ms()),
            "summary": str(s.get("summary") or "")[:450],
            "messages": clean_msgs,
        })

    clean_sessions.sort(key=lambda item: item["updatedAt"], reverse=True)
    valid_ids = {s["id"] for s in clean_sessions}
    active_id = raw.get("activeSessionId")
    if active_id is not None:
        active_id = str(active_id)[:80]
        if active_id not in valid_ids and not raw.get("awaitingNewChat"):
            active_id = clean_sessions[0]["id"] if clean_sessions else None
    elif clean_sessions and not raw.get("awaitingNewChat"):
        active_id = clean_sessions[0]["id"]

    raw_facts = raw.get("userFacts") if isinstance(raw.get("userFacts"), list) else []
    clean_facts: List[str] = []
    seen_lower = set()
    for f in raw_facts:
        text = re.sub(r"\s+", " ", str(f or "").strip())[:180]
        if text and text.lower() not in seen_lower:
            seen_lower.add(text.lower())
            clean_facts.append(text)
        if len(clean_facts) >= MAX_USER_FACTS:
            break

    return {
        "activeSessionId": active_id,
        "awaitingNewChat": bool(raw.get("awaitingNewChat", False)),
        "sessions": clean_sessions[:MAX_SESSIONS],
        "userFacts": clean_facts,
        "updatedAt": int(raw.get("updatedAt") or _now_ms()),
    }


def _read_local_all() -> Dict[str, Any]:
    with _local_store_lock:
        if not LOCAL_CHAT_CACHE_FILE.exists():
            return {}
        try:
            return json_loads_safe(LOCAL_CHAT_CACHE_FILE.read_text(encoding="utf-8"))
        except Exception:
            return {}


def json_loads_safe(raw_str: str) -> Dict[str, Any]:
    import json
    data = json.loads(raw_str)
    return data if isinstance(data, dict) else {}


def _write_local_all(all_data: Dict[str, Any]) -> None:
    import json
    with _local_store_lock:
        try:
            LOCAL_CHAT_CACHE_FILE.write_text(
                json.dumps(all_data, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except Exception:
            logger.debug("Local chat cache write skipped (read-only filesystem).")


def load_user_chat_store(uid: str, firestore_getter: Optional[Callable] = None) -> Dict[str, Any]:
    if not uid:
        return _default_store()

    firestore_data = None
    if firestore_getter:
        try:
            db = firestore_getter()
            snap = db.collection(CHAT_MEMORY_COLLECTION).document(uid).get()
            if snap.exists:
                firestore_data = snap.to_dict()
        except Exception:
            logger.debug("Firestore chat memory read unavailable; using local fallback.")

    local_all = _read_local_all()
    local_data = local_all.get(uid)

    if firestore_data and local_data:
        fs_ts = int(firestore_data.get("updatedAt") or 0)
        loc_ts = int(local_data.get("updatedAt") or 0)
        chosen = firestore_data if fs_ts >= loc_ts else local_data
        return _sanitize_store(chosen)
    if firestore_data:
        return _sanitize_store(firestore_data)
    if local_data:
        return _sanitize_store(local_data)
    return _default_store()


def save_user_chat_store(uid: str, store: Dict[str, Any], firestore_getter: Optional[Callable] = None) -> Dict[str, Any]:
    clean = _sanitize_store(store)
    clean["updatedAt"] = _now_ms()
    if not uid:
        return clean

    local_all = _read_local_all()
    local_all[uid] = clean
    _write_local_all(local_all)

    if firestore_getter:
        try:
            db = firestore_getter()
            db.collection(CHAT_MEMORY_COLLECTION).document(uid).set(clean)
        except Exception:
            logger.debug("Firestore chat memory write unavailable; persisted to local cache.")

    return clean


# ============================================================================
# FACT EXTRACTION & HISTORICAL CONTEXT RETRIEVAL
# ============================================================================

def _tokenize(text: str) -> List[str]:
    raw_tokens = re.findall(r"[a-z0-9+#.-]{2,}", (text or "").lower())
    return [t.strip(".-") for t in raw_tokens if len(t.strip(".-")) >= 2 and t.strip(".-") not in STOPWORDS]


def _update_session_summary(session: Dict[str, Any]) -> None:
    user_prompts = [
        re.sub(r"\s+", " ", m["content"]).strip()[:95]
        for m in session.get("messages", [])
        if m.get("role") == "user" and m.get("content")
    ]
    if not user_prompts:
        session["summary"] = ""
        return
    distinct = []
    seen = set()
    for p in user_prompts:
        key = p.lower()
        if key not in seen:
            seen.add(key)
            distinct.append(p)
    joined = " | ".join(distinct[-4:])
    session["summary"] = joined[:420]


def extract_and_merge_user_facts(existing_facts: List[str], user_message: str) -> List[str]:
    text = (user_message or "").strip()
    if not text:
        return existing_facts

    discovered: List[str] = []
    for rx in FACT_PATTERNS:
        for match in rx.finditer(text):
            full_phrase = re.sub(r"\s+", " ", match.group(0).strip(" ,.;:!?"))
            if 5 <= len(full_phrase) <= 170:
                discovered.append(full_phrase)

    if not discovered:
        return existing_facts

    merged = list(existing_facts)
    seen = {f.lower() for f in merged}
    for fact in discovered:
        if fact.lower() not in seen:
            seen.add(fact.lower())
            merged.append(fact)

    return merged[-MAX_USER_FACTS:]


def retrieve_relevant_history(
    store: Dict[str, Any],
    current_session_id: str,
    user_prompt: str,
    recent_active_messages: List[Dict[str, Any]],
) -> str:
    """
    Builds a concise, high-signal historical memory block combining:
    1) Persistent user facts & preferences learned across sessions.
    2) Top relevant Q&A snippets from previous conversations (and older turns
       outside the active window of the current session).
    3) Recent past conversation titles/topics so broad follow-ups still have continuity.
    """
    sections: List[str] = []

    user_facts = store.get("userFacts") or []
    if user_facts:
        facts_lines = "\n".join(f"- {fact}" for fact in user_facts[-15:])
        sections.append(f"Persistent User Profile & Preferences:\n{facts_lines}")

    # Combine tokens from the new prompt + the immediately preceding user message for coreference
    context_seed = user_prompt
    if recent_active_messages:
        last_user = next(
            (m["content"] for m in reversed(recent_active_messages) if m.get("role") == "user"),
            "",
        )
        if last_user:
            context_seed = f"{user_prompt} {last_user[:200]}"

    query_tokens = set(_tokenize(context_seed))

    # Candidate Q&A pairs from:
    # (a) All other sessions
    # (b) Older messages in the current session that fell off the 24-turn sliding window
    candidates: List[Tuple[float, str]] = []
    sessions = store.get("sessions") or []

    for idx, sess in enumerate(sessions):
        sid = sess.get("id")
        msgs = sess.get("messages") or []
        if sid == current_session_id:
            if len(msgs) <= MAX_ACTIVE_CONTEXT_TURNS:
                continue
            searchable_msgs = msgs[:-MAX_ACTIVE_CONTEXT_TURNS]
            source_label = "Earlier in this chat"
        else:
            searchable_msgs = msgs
            source_label = f"Past session \"{sess.get('title', 'Conversation')}\""

        recency_weight = max(0.35, 1.0 - (idx * 0.05))

        # Pair user prompt + following assistant reply
        i = 0
        while i < len(searchable_msgs):
            m = searchable_msgs[i]
            if m.get("role") == "user":
                u_text = m.get("content", "")
                a_text = ""
                if i + 1 < len(searchable_msgs) and searchable_msgs[i + 1].get("role") == "assistant":
                    a_text = searchable_msgs[i + 1].get("content", "")
                    i += 1
                pair_text = f"{u_text} {a_text}"
                pair_tokens = set(_tokenize(pair_text))
                overlap = len(query_tokens & pair_tokens)
                score = (overlap * 2.2 + (0.6 if query_tokens and overlap > 0 else 0.0)) * recency_weight

                # Boost direct substring / multi-word topic matches
                prompt_lower = (user_prompt or "").lower()
                for tok in query_tokens:
                    if len(tok) >= 5 and tok in u_text.lower():
                        score += 0.75 * recency_weight

                # If user explicitly asks about past chats / history / memory, include recent exchanges even with low lexical overlap
                asks_history = bool(re.search(
                    r"\b(previous|earlier|last time|before|remember|history|past chat|we discussed|what did i|who am i)\b",
                    prompt_lower,
                ))
                if asks_history and score < 1.0:
                    score = 1.0 * recency_weight

                if score >= 0.85:
                    snippet = f"[{source_label}]\nUser: {u_text[:280]}"
                    if a_text:
                        snippet += f"\nAssistant: {a_text[:340]}"
                    candidates.append((score, snippet))
            i += 1

    candidates.sort(key=lambda item: item[0], reverse=True)
    if candidates:
        top_snippets = "\n\n".join(snippet for _, snippet in candidates[:4])
        sections.append(f"Relevant Historical Conversation Context:\n{top_snippets}")

    # Include compact overview of up to 4 recent past sessions for general continuity
    other_sessions = [s for s in sessions if s.get("id") != current_session_id and s.get("messages")]
    if other_sessions:
        recent_topics = "\n".join(
            f"- {s.get('title', 'Chat')}: {(s.get('summary') or '')[:140]}"
            for s in other_sessions[:4]
        )
        sections.append(f"Recent Previous Sessions Summary:\n{recent_topics}")

    return "\n\n".join(sections)


def resolve_or_prepare_session(
    store: Dict[str, Any],
    requested_session_id: Optional[str] = None,
    client_history: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Finds the continuous active session (or creates one if none exists yet).
    Never creates duplicate sessions on ordinary prompt turns.
    """
    sessions: List[Dict[str, Any]] = store.setdefault("sessions", [])
    target_id = (requested_session_id or "").strip() or (
        None if store.get("awaitingNewChat") else store.get("activeSessionId")
    )

    if target_id:
        for sess in sessions:
            if sess.get("id") == target_id:
                store["activeSessionId"] = sess["id"]
                store["awaitingNewChat"] = False
                return sess

    new_id = (
        target_id
        if target_id and re.fullmatch(r"[A-Za-z0-9_-]{6,80}", target_id)
        else generate_session_id()
    )

    seeded_messages: List[Dict[str, Any]] = []
    if isinstance(client_history, list) and not store.get("awaitingNewChat"):
        for turn in client_history[-MAX_ACTIVE_CONTEXT_TURNS:]:
            if isinstance(turn, dict) and turn.get("role") in ("user", "assistant") and turn.get("content"):
                seeded_messages.append({
                    "role": turn["role"],
                    "content": str(turn["content"])[:MAX_STORED_MSG_CHARS],
                    "ts": _now_ms(),
                })

    now = _now_ms()
    new_sess = {
        "id": new_id,
        "title": derive_session_title(seeded_messages[0]["content"]) if seeded_messages else "New Conversation",
        "createdAt": now,
        "updatedAt": now,
        "summary": "",
        "messages": seeded_messages,
    }
    _update_session_summary(new_sess)
    sessions.insert(0, new_sess)
    store["activeSessionId"] = new_id
    store["awaitingNewChat"] = False
    return new_sess


def record_turn_in_store(
    store: Dict[str, Any],
    session: Dict[str, Any],
    user_message: str,
    assistant_reply: str,
    provider: str = "chatgpt",
) -> None:
    now = _now_ms()
    msgs = session.setdefault("messages", [])
    if not msgs or session.get("title") in ("New Conversation", "Conversation", ""):
        session["title"] = derive_session_title(user_message)

    msgs.append({
        "role": "user",
        "content": user_message[:MAX_STORED_MSG_CHARS],
        "ts": now,
    })
    msgs.append({
        "role": "assistant",
        "content": assistant_reply[:MAX_STORED_MSG_CHARS],
        "ts": now + 1,
        "provider": provider,
    })
    if len(msgs) > MAX_MESSAGES_PER_SESSION:
        session["messages"] = msgs[-MAX_MESSAGES_PER_SESSION:]

    session["updatedAt"] = now + 1
    _update_session_summary(session)

    store["userFacts"] = extract_and_merge_user_facts(store.get("userFacts") or [], user_message)
    store["activeSessionId"] = session["id"]
    store["awaitingNewChat"] = False

    # Move updated session to top
    store["sessions"] = sorted(
        store.get("sessions") or [],
        key=lambda item: item.get("updatedAt", 0),
        reverse=True,
    )[:MAX_SESSIONS]


# ============================================================================
# OPENAI CHATGPT INTEGRATION WITH CONTINUOUS CONTEXT & RESILIENT FALLBACK
# ============================================================================

def resolve_openai_api_key(override_key: Optional[str] = None) -> Optional[str]:
    if override_key and override_key.strip():
        return override_key.strip()
    env_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    return env_key or None


def generate_chatgpt_reply(
    *,
    system_prompt: str,
    session_messages: List[Dict[str, Any]],
    user_message: str,
    think_mode: bool = False,
    openai_key_override: Optional[str] = None,
    groq_client_getter: Optional[Callable] = None,
    groq_model: str = "openai/gpt-oss-120b",
) -> Dict[str, str]:
    """
    Calls OpenAI ChatGPT (`https://api.openai.com/v1/chat/completions`) with the
    full continuous conversation history + retrieved historical context.
    Automatically falls back to Groq (`openai/gpt-oss-120b`) if OpenAI credentials
    are missing, expired, or rate-limited so the continuous session never breaks.
    """
    assembled_messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for turn in session_messages[-MAX_ACTIVE_CONTEXT_TURNS:]:
        role = turn.get("role")
        content = str(turn.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            assembled_messages.append({"role": role, "content": content})
    assembled_messages.append({"role": "user", "content": user_message})

    openai_key = resolve_openai_api_key(openai_key_override)
    openai_error_detail = None

    if openai_key:
        configured_model = (os.getenv("OPENAI_MODEL") or "gpt-4o-mini").strip()
        think_model = (os.getenv("OPENAI_THINK_MODEL") or "gpt-4o").strip()
        candidate_models = [think_model, configured_model] if think_mode else [configured_model]
        if "gpt-4o-mini" not in candidate_models:
            candidate_models.append("gpt-4o-mini")

        for model_name in dict.fromkeys(candidate_models):
            try:
                resp = requests.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {openai_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": model_name,
                        "messages": assembled_messages,
                        "temperature": 0.5 if think_mode else 0.7,
                    },
                    timeout=45,
                )
                if resp.ok:
                    payload = resp.json()
                    content = (
                        payload.get("choices", [{}])[0]
                        .get("message", {})
                        .get("content", "")
                    )
                    if isinstance(content, str) and content.strip():
                        return {
                            "reply": content.strip(),
                            "provider": "chatgpt",
                            "model": payload.get("model") or model_name,
                        }
                else:
                    err_json = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
                    err_code = (err_json.get("error") or {}).get("code") or f"HTTP {resp.status_code}"
                    openai_error_detail = f"OpenAI ChatGPT ({model_name}) returned {err_code}"
                    # Only retry next OpenAI model if model-level error; break on invalid_api_key / insufficient_quota
                    if err_code in ("invalid_api_key", "insufficient_quota"):
                        break
            except requests.RequestException as exc:
                openai_error_detail = f"OpenAI request failed: {type(exc).__name__}"
                break

        if openai_error_detail:
            logger.warning("%s — falling back to secondary GPT engine.", openai_error_detail)

    if groq_client_getter and os.getenv("GROQ_API_KEY"):
        response = groq_client_getter().chat.completions.create(
            model=groq_model,
            messages=assembled_messages,
        )
        answer = (response.choices[0].message.content or "").strip()
        if answer:
            return {
                "reply": answer,
                "provider": "gpt-oss",
                "model": groq_model,
            }

    if openai_error_detail:
        raise RuntimeError(f"{openai_error_detail}. Check OPENAI_API_KEY in .env.")
    raise RuntimeError("No AI provider is configured. Set OPENAI_API_KEY or GROQ_API_KEY in .env.")
