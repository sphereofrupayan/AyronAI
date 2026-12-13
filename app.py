from functools import lru_cache, wraps
from threading import Lock
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import hmac
import re
import secrets
import smtplib
import ssl

from flask import Flask, request, jsonify, redirect, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix
from groq import Groq
from dotenv import load_dotenv, set_key
from pypdf import PdfReader
from google.api_core.exceptions import GoogleAPICallError
from google.auth.exceptions import GoogleAuthError
import os
import json
import logging
from pathlib import Path
import requests

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from firebase_admin import exceptions as firebase_exceptions
from firebase_admin import firestore

import gmail_integration as gmail
from chat_memory import (
    generate_chatgpt_reply,
    load_user_chat_store,
    record_turn_in_store,
    resolve_openai_api_key,
    resolve_or_prepare_session,
    retrieve_relevant_history,
    save_user_chat_store,
)
from smart_scheduler import (
    DEFAULT_GEMINI_MODELS,
    build_google_oauth_authorize_url,
    build_tz,
    clear_user_calendar_tokens,
    delete_google_calendar_event,
    exchange_oauth_code_for_tokens,
    fetch_google_calendar_events,
    generate_optimized_timetable,
    get_google_redirect_uri,
    load_user_calendar_tokens,
    parse_iso_to_tz,
    parse_tasks_from_prompt,
    resolve_gemini_api_key,
    resolve_valid_google_access_token,
    run_home_build_agent,
    save_user_calendar_tokens,
    server_google_oauth_configured,
    sync_blocks_to_google_calendar,
    sync_rich_events_to_google_calendar,
    update_google_calendar_task_completion,
    verify_oauth_state_token,
)
from gmail_agent import (
    create_gmail_draft,
    execute_gmail_message_action,
    get_gmail_profile,
    get_single_gmail_message,
    issue_send_approval_token,
    list_recent_gmail_messages,
    run_gmail_workspace_agent,
    send_approved_gmail_message,
)


env_path = Path(__file__).parent / ".env"
load_dotenv(dotenv_path=env_path)

app = Flask(__name__, static_folder=None)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
logger = logging.getLogger(__name__)

CRICKET_API_KEY = os.getenv("CRICKET_API_KEY")
OPENWEATHER_API_KEY = os.getenv("OPENWEATHER_API_KEY")
CALENDARIFIC_COUNTRY = os.getenv("CALENDARIFIC_COUNTRY", "IN").strip().upper()

GROQ_MODEL = "openai/gpt-oss-120b"
FIREBASE_PUBLIC_CONFIG = {
    "apiKey": os.getenv("FIREBASE_API_KEY"),
    "authDomain": os.getenv("FIREBASE_AUTH_DOMAIN"),
    "projectId": os.getenv("FIREBASE_PROJECT_ID"),
    "storageBucket": os.getenv("FIREBASE_STORAGE_BUCKET"),
    "messagingSenderId": os.getenv("FIREBASE_MESSAGING_SENDER_ID"),
    "appId": os.getenv("FIREBASE_APP_ID"),
}
EMAIL_OTP_COLLECTION = "emailOtpChallenges"
EMAIL_OTP_RATE_COLLECTION = "emailOtpRateLimits"
EMAIL_OTP_LIFETIME = timedelta(minutes=10)
EMAIL_OTP_WINDOW = timedelta(minutes=15)
EMAIL_OTP_MAX_ATTEMPTS = 5
_firebase_app = None
_firebase_app_lock = Lock()


@lru_cache(maxsize=1)
def get_groq_client():
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("AI features are unavailable because GROQ_API_KEY is not configured.")
    return Groq(api_key=api_key)


@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(self), geolocation=(self)"
    if request.is_secure:
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    if request.path.startswith(("/api/", "/auth/")) or request.method != "GET":
        response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' https://www.gstatic.com https://apis.google.com "
        "https://www.google.com https://www.recaptcha.net; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: blob: https://*.googleusercontent.com https://images.unsplash.com; "
        "connect-src 'self' https://identitytoolkit.googleapis.com "
        "https://securetoken.googleapis.com https://firestore.googleapis.com "
        "https://firebaseinstallations.googleapis.com https://www.googleapis.com; "
        "frame-src https://*.firebaseapp.com https://accounts.google.com "
        "https://www.google.com https://recaptcha.google.com https://www.recaptcha.net; "
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    )
    return response


def get_firebase_app():
    global _firebase_app

    if _firebase_app is not None:
        return _firebase_app

    project_id = os.getenv("FIREBASE_PROJECT_ID")
    if not project_id:
        raise RuntimeError("FIREBASE_PROJECT_ID is not configured.")

    with _firebase_app_lock:
        if _firebase_app is not None:
            return _firebase_app

        try:
            _firebase_app = firebase_admin.get_app()
        except ValueError:
            service_account_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
            if service_account_json:
                service_account = json.loads(service_account_json)
                if service_account.get("project_id") != project_id:
                    raise ValueError(
                        "Firebase service account project_id does not match "
                        "FIREBASE_PROJECT_ID."
                    )
                credential = credentials.Certificate(service_account)
                _firebase_app = firebase_admin.initialize_app(
                    credential,
                    options={"projectId": project_id}
                )
            else:
                _firebase_app = firebase_admin.initialize_app(
                    options={"projectId": project_id}
                )

    return _firebase_app


def require_firebase_user(handler):
    @wraps(handler)
    def wrapped(*args, **kwargs):
        authorization = request.headers.get("Authorization", "")
        scheme, separator, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not separator or not token.strip():
            return jsonify({"error": "Authentication required."}), 401

        try:
            firebase_app = get_firebase_app()
        except (firebase_exceptions.FirebaseError, GoogleAPICallError,
                GoogleAuthError, RuntimeError, ValueError):
            logger.exception("Firebase Admin SDK is not configured.")
            return jsonify({"error": "Authentication service is temporarily unavailable."}), 503

        try:
            claims = firebase_auth.verify_id_token(
                token.strip(),
                app=firebase_app,
                check_revoked=True
            )
        except (firebase_auth.InvalidIdTokenError,
                firebase_auth.ExpiredIdTokenError,
                firebase_auth.RevokedIdTokenError,
                firebase_auth.UserNotFoundError,
                ValueError):
            return jsonify({"error": "Your session is invalid or expired. Sign in again."}), 401
        except (firebase_exceptions.FirebaseError, RuntimeError, json.JSONDecodeError):
            logger.exception("Firebase token verification is unavailable.")
            return jsonify({"error": "Authentication service is temporarily unavailable."}), 503

        request.firebase_user = claims
        return handler(*args, **kwargs)

    return wrapped


def require_groq_api_key(handler):
    @wraps(handler)
    def wrapped(*args, **kwargs):
        if not (os.getenv("OPENAI_API_KEY") or os.getenv("GROQ_API_KEY")):
            return jsonify({
                "error": "AI features are unavailable because neither OPENAI_API_KEY nor GROQ_API_KEY is configured."
            }), 503
        return handler(*args, **kwargs)

    return wrapped


def email_otp_missing_settings():
    missing = []
    secret = os.getenv("EMAIL_OTP_SECRET", "")
    if len(secret.encode("utf-8")) < 32:
        missing.append("EMAIL_OTP_SECRET")
    for key in ("SMTP_USERNAME", "SMTP_PASSWORD"):
        if not os.getenv(key, "").strip():
            missing.append(key)

    try:
        port = int(os.getenv("SMTP_PORT", "587"))
    except ValueError:
        port = 0
    if not os.getenv("SMTP_HOST", "smtp.gmail.com").strip():
        missing.append("SMTP_HOST")
    if not 1 <= port <= 65535:
        missing.append("SMTP_PORT")
    return missing


def email_otp_is_configured():
    return not email_otp_missing_settings()


def email_otp_setup_error():
    missing = email_otp_missing_settings()
    if not missing:
        return None
    return (
        "Email code sign-in is not configured on this server. Set: "
        + ", ".join(missing)
        + "."
    )


def get_firestore_client():
    return firestore.client(app=get_firebase_app())


def consume_email_otp_rate_limit(database, key, limit):
    document_id = hashlib.sha256(key.encode("utf-8")).hexdigest()
    rate_ref = database.collection(EMAIL_OTP_RATE_COLLECTION).document(document_id)
    transaction = database.transaction()

    @firestore.transactional
    def update_rate(transaction):
        snapshot = rate_ref.get(transaction=transaction)
        now = datetime.now(timezone.utc)
        data = snapshot.to_dict() or {}
        window_start = data.get("window_started_at")
        if window_start and now - window_start < EMAIL_OTP_WINDOW:
            count = int(data.get("count", 0))
            if count >= limit:
                return False
            transaction.update(rate_ref, {"count": count + 1})
        else:
            transaction.set(rate_ref, {
                "count": 1,
                "window_started_at": now,
                "rate_limit_expires_at": now + timedelta(days=1)
            })
        return True

    return update_rate(transaction)


def send_email_otp_message(email_address, code):
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM") or username
    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("SMTP_PORT", "587"))

    message = EmailMessage()
    message["Subject"] = "Your Ayron sign-in code"
    message["From"] = sender
    message["To"] = email_address
    message.set_content(
        f"Your Ayron verification code is {code}.\n\n"
        "This code expires in 10 minutes and can only be used once. "
        "If you did not request it, you can ignore this email."
    )

    context = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=context, timeout=15) as server:
            server.login(username, password)
            server.send_message(message)
        return

    with smtplib.SMTP(host, port, timeout=15) as server:
        server.ehlo()
        server.starttls(context=context)
        server.ehlo()
        server.login(username, password)
        server.send_message(message)


def ask_groq(system_prompt, user_prompt):
    """Shared LLM helper leveraging ChatGPT with automatic Groq GPT fallback."""
    result = generate_chatgpt_reply(
        system_prompt=system_prompt,
        session_messages=[],
        user_message=user_prompt,
        openai_key_override=request.headers.get("X-OpenAI-Api-Key", "").strip() or None,
        groq_client_getter=get_groq_client,
        groq_model=GROQ_MODEL,
    )
    return result["reply"]


def search_web(query, search_depth="fast", max_results=6):
    api_key = os.getenv("TAVILY_API_KEY")
    if not api_key:
        raise RuntimeError("Web search is unavailable because TAVILY_API_KEY is not configured.")

    response = requests.post(
        "https://api.tavily.com/search",
        json={
            "api_key": api_key,
            "query": query,
            "search_depth": search_depth,
            "max_results": max_results,
            "include_answer": False,
        },
        timeout=20,
    )
    response.raise_for_status()
    payload = response.json()
    results = payload.get("results")
    if not isinstance(results, list):
        raise ValueError("Tavily returned an invalid search response.")

    clean_results = []
    for result in results:
        if not isinstance(result, dict):
            continue
        url = result.get("url")
        title = result.get("title")
        content = result.get("content")
        if isinstance(url, str) and url.startswith(("https://", "http://")):
            clean_results.append({
                "title": title if isinstance(title, str) else url,
                "url": url,
                "content": content if isinstance(content, str) else "",
            })
    return clean_results


@app.post("/api/web-search")
@require_firebase_user
def web_search():
    data = request.get_json(silent=True)
    query = data.get("query", "") if isinstance(data, dict) else ""
    if not isinstance(query, str):
        return jsonify({"error": "Enter a search query of up to 500 characters."}), 400
    query = query.strip()
    if not query or len(query) > 500:
        return jsonify({"error": "Enter a search query of up to 500 characters."}), 400
    try:
        results = search_web(query)
    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503
    except (requests.RequestException, ValueError):
        logger.exception("Web search request failed.")
        return jsonify({"error": "Web search failed. Check the Tavily configuration and try again."}), 502
    return jsonify({"results": results})


@app.post("/api/deep-research")
@require_firebase_user
def deep_research():
    data = request.get_json(silent=True)
    query = data.get("query", "") if isinstance(data, dict) else ""
    if not isinstance(query, str):
        return jsonify({"error": "Enter a research question of up to 500 characters."}), 400
    query = query.strip()
    if not query or len(query) > 500:
        return jsonify({"error": "Enter a research question of up to 500 characters."}), 400
    if not os.getenv("OPENAI_API_KEY"):
        return jsonify({"error": "Deep research is unavailable because OPENAI_API_KEY is not configured."}), 503

    try:
        sources = search_web(query, search_depth="advanced", max_results=8)
        if not sources:
            return jsonify({"error": "No sources were found. Try a more specific question."}), 404

        source_text = "\n\n".join(
            f"Source: {source['title']}\nURL: {source['url']}\n"
            f"Excerpt: {source['content'][:1800]}"
            for source in sources
        )
        response = requests.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {os.getenv('OPENAI_API_KEY')}"},
            json={
                "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "Write a concise, balanced research report using only the supplied "
                            "web sources. Cite claims with markdown links to the source URLs. "
                            "Note uncertainty or conflicting evidence."
                        ),
                    },
                    {
                        "role": "user",
                        "content": f"Research question: {query}\n\nWeb sources:\n{source_text}",
                    },
                ],
                "max_tokens": 1200,
            },
            timeout=45,
        )
        response.raise_for_status()
        payload = response.json()
        report = payload.get("choices", [{}])[0].get("message", {}).get("content")
        if not isinstance(report, str) or not report.strip():
            raise ValueError("OpenAI returned an empty research report.")
    except RuntimeError as error:
        return jsonify({"error": str(error)}), 503
    except requests.RequestException:
        logger.exception("Deep research request failed.")
        return jsonify({"error": "Deep research failed. Check the API configuration and try again."}), 502
    except (ValueError, IndexError, KeyError, TypeError):
        logger.exception("Deep research returned an invalid response.")
        return jsonify({"error": "Deep research returned an invalid response. Please try again."}), 502

    return jsonify({"report": report, "sources": sources})


def _generate_cloudflare_image(prompt: str) -> str:
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    api_token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    if not account_id or not api_token:
        raise RuntimeError(
            "Image generation is unavailable. Configure CLOUDFLARE_ACCOUNT_ID "
            "and CLOUDFLARE_API_TOKEN on the server."
        )
    if not re.fullmatch(r"[a-fA-F0-9]{32}", account_id):
        raise ValueError("CLOUDFLARE_ACCOUNT_ID must be a 32-character hexadecimal ID.")

    model = os.getenv("CLOUDFLARE_IMAGE_MODEL", "@cf/black-forest-labs/flux-1-schnell")
    endpoint = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}"
    response = requests.post(
        endpoint,
        headers={"Authorization": f"Bearer {api_token}"},
        json={"prompt": prompt, "steps": 4},
        timeout=90,
    )
    response.raise_for_status()
    payload = response.json()
    image = payload.get("result", {}).get("image")
    if payload.get("success") is False or not isinstance(image, str) or not image:
        raise ValueError("Cloudflare returned an invalid image response.")
    return f"data:image/jpeg;base64,{image}"


@app.post("/api/generate-image")
@require_firebase_user
def generate_image():
    data = request.get_json(silent=True)
    prompt = data.get("prompt", "") if isinstance(data, dict) else ""
    if not isinstance(prompt, str):
        return jsonify({"error": "Describe an image in up to 1,000 characters."}), 400
    prompt = prompt.strip()
    if not prompt or len(prompt) > 1000:
        return jsonify({"error": "Describe an image in up to 1,000 characters."}), 400

    try:
        image_data_url = _generate_cloudflare_image(prompt)
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 502
    except requests.RequestException:
        logger.exception("Image generation request failed.")
        return jsonify({"error": "Image generation failed. Check the Cloudflare configuration and try again."}), 502

    return jsonify({"image": image_data_url, "promptUsed": prompt})


@app.post("/api/edit-image")
@require_firebase_user
def edit_image():
    """
    Edits an existing or generated image using an edit instruction.
    Tries Gemini native image editing first if available, and seamlessly falls back
    to Vision/LLM-guided prompt synthesis + Cloudflare Flux regeneration so edits
    always succeed on free-tier deployments.
    """
    data = request.get_json(silent=True) or {}
    edit_instruction = str(data.get("prompt") or "").strip()
    original_prompt = str(data.get("originalPrompt") or "").strip()
    image_data_url = str(data.get("image") or "").strip()

    if not edit_instruction or len(edit_instruction) > 1000:
        return jsonify({"error": "Describe how you want to edit the image (up to 1,000 characters)."}), 400

    # 1. Try Gemini native image editing if GEMINI_API_KEY is available and source image provided
    gemini_key = _resolve_request_gemini_key()
    raw_b64 = ""
    mime_type = "image/jpeg"
    if image_data_url.startswith("data:") and "," in image_data_url:
        hdr, raw_b64 = image_data_url.split(",", 1)
        if ":" in hdr and ";" in hdr:
            mime_type = hdr.split(":", 1)[1].split(";", 1)[0]

    if gemini_key and raw_b64:
        try:
            from google import genai
            client = genai.Client(api_key=gemini_key, http_options={"retry_options": {"attempts": 1}})
            for img_model in ("gemini-3.1-flash-image", "gemini-3.1-flash-lite-image"):
                try:
                    interaction = client.interactions.create(
                        model=img_model,
                        input=[
                            {"type": "text", "text": edit_instruction},
                            {"type": "image", "data": raw_b64, "mime_type": mime_type},
                        ],
                        store=False,
                        timeout=35.0,
                    )
                    if getattr(interaction, "output_image", None) and getattr(interaction.output_image, "data", None):
                        out_mime = getattr(interaction.output_image, "mime_type", None) or "image/png"
                        return jsonify({
                            "image": f"data:{out_mime};base64,{interaction.output_image.data}",
                            "promptUsed": edit_instruction,
                            "engine": img_model,
                        })
                except Exception:
                    continue
        except Exception:
            pass

    # 2. Synthesize a detailed, cohesive Flux prompt preserving the original scene + applying the edit
    combined_prompt = (
        f"{original_prompt}. Modify the scene with this edit: {edit_instruction}"
        if original_prompt
        else edit_instruction
    )
    if os.getenv("GROQ_API_KEY"):
        try:
            refined = ask_groq(
                "You rewrite image generation prompts. Given an original image description and a requested edit, "
                "output ONLY a single vivid, concise image-generation prompt (max 90 words) that preserves the main "
                "subject and composition while cleanly applying the requested edit. No quotes, no preamble.",
                f"Original image description: {original_prompt or 'Not provided'}\nRequested edit: {edit_instruction}",
            )
            if refined and refined.strip():
                combined_prompt = refined.strip().strip('"').strip("'")[:900]
        except Exception:
            pass

    try:
        edited_data_url = _generate_cloudflare_image(combined_prompt)
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 502
    except requests.RequestException:
        logger.exception("Image edit generation failed.")
        return jsonify({"error": "Image editing failed. Please try again."}), 502

    return jsonify({
        "image": edited_data_url,
        "promptUsed": combined_prompt,
        "engine": "flux-edit",
    })


@app.post("/api/transcribe-audio")
@require_firebase_user
def transcribe_audio():
    """
    Universal server-side speech-to-text fallback for Voice Chat across all browsers
    (uses Groq Whisper free tier, with Gemini audio fallback).
    """
    if "audio" not in request.files:
        return jsonify({"error": "No audio recording uploaded."}), 400
    audio_file = request.files["audio"]
    audio_bytes = audio_file.read()
    if not audio_bytes:
        return jsonify({"error": "Audio recording was empty."}), 400
    if len(audio_bytes) > 15 * 1024 * 1024:
        return jsonify({"error": "Audio recording is too large (max 15 MB)."}), 400

    filename = audio_file.filename or "voice.webm"
    mime_type = audio_file.mimetype or "audio/webm"

    if os.getenv("GROQ_API_KEY"):
        try:
            transcript = get_groq_client().audio.transcriptions.create(
                file=(filename, audio_bytes, mime_type),
                model="whisper-large-v3-turbo",
                response_format="text",
            )
            text = str(transcript or "").strip()
            if text:
                return jsonify({"text": text})
        except Exception as exc:
            logger.warning("Groq Whisper transcription failed (%s); trying Gemini fallback.", exc)

    gemini_key = _resolve_request_gemini_key()
    if gemini_key:
        try:
            import base64
            from google import genai
            client = genai.Client(api_key=gemini_key, http_options={"retry_options": {"attempts": 1}})
            b64_audio = base64.b64encode(audio_bytes).decode("ascii")
            for m_name in ("gemini-3.5-transcribe", "gemini-3.5-flash-lite", "gemini-4-hydrogen"):
                try:
                    interaction = client.interactions.create(
                        model=m_name,
                        input=[
                            {"type": "text", "text": "Transcribe the spoken words accurately. Return only the transcript text."},
                            {"type": "audio", "data": b64_audio, "mime_type": mime_type},
                        ],
                        store=False,
                        timeout=25.0,
                    )
                    text = (interaction.output_text or "").strip()
                    if text:
                        return jsonify({"text": text})
                except Exception:
                    continue
        except Exception:
            pass

    return jsonify({"error": "Could not transcribe audio right now. Check microphone or try typing."}), 502


def extract_pdf_text(file_storage):
    """Extracts text from an uploaded PDF file. Raises on failure."""
    reader = PdfReader(file_storage)
    text = ""
    for page in reader.pages:
        text += page.extract_text() or ""
    return text


@lru_cache(maxsize=3)
def get_calendarific_holidays(year, country):
    response = requests.get(
        "https://calendarific.com/api/v2/holidays",
        params={
            "api_key": os.getenv("CALENDARIFIC_API_KEY"),
            "country": country,
            "year": year,
        },
        timeout=8,
    )
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, dict) or payload.get("meta", {}).get("code") != 200:
        raise ValueError("Calendarific returned an unsuccessful response.")

    holidays = payload.get("response", {}).get("holidays")
    if not isinstance(holidays, list):
        raise ValueError("Calendarific returned an invalid holiday list.")
    return holidays


@app.route("/")
def home():
    return send_from_directory(".", "index.html")


@app.get("/api/special-date")
def special_date():
    if not os.getenv("CALENDARIFIC_API_KEY"):
        return jsonify({"error": "Special dates are not configured on this server."}), 503
    if not re.fullmatch(r"[A-Z]{2}", CALENDARIFIC_COUNTRY):
        logger.error("CALENDARIFIC_COUNTRY must be a two-letter country code.")
        return jsonify({"error": "Special dates are not configured correctly."}), 500

    india_timezone = timezone(timedelta(hours=5, minutes=30))
    today = datetime.now(india_timezone).date()
    try:
        holidays = get_calendarific_holidays(today.year, CALENDARIFIC_COUNTRY)
        upcoming = []
        for holiday in holidays:
            if not isinstance(holiday, dict):
                raise ValueError("Calendarific returned an invalid holiday.")
            holiday_date_data = holiday.get("date")
            if not isinstance(holiday_date_data, dict) or not isinstance(
                holiday_date_data.get("iso"), str
            ):
                raise ValueError("Calendarific returned an invalid holiday date.")
            holiday_date = datetime.strptime(
                holiday_date_data["iso"][:10], "%Y-%m-%d"
            ).date()
            name = holiday.get("name")
            if holiday_date >= today and isinstance(name, str) and name:
                upcoming.append((holiday_date, name))
        if not upcoming:
            return jsonify({"holiday": None})

        next_date = min(date for date, _ in upcoming)
        names = [name for date, name in upcoming if date == next_date]
        return jsonify({
            "holiday": {
                "date": next_date.isoformat(),
                "names": names,
            }
        })
    except (requests.RequestException, ValueError, KeyError, TypeError) as error:
        logger.warning("Calendarific request failed (%s).", type(error).__name__)
        return jsonify({"error": "Special dates are unavailable right now."}), 503


@app.get("/api/firebase-config")
def firebase_config():
    required = ("apiKey", "authDomain", "projectId", "messagingSenderId", "appId")
    missing = [key for key in required if not FIREBASE_PUBLIC_CONFIG.get(key)]
    if missing:
        return jsonify({
            "error": (
                "Firebase sign-in is not configured. Set the Firebase web "
                "configuration environment variables."
            )
        }), 503
    return jsonify({
        **FIREBASE_PUBLIC_CONFIG,
        "emailOtpEnabled": email_otp_is_configured(),
        "emailOtpMissingSettings": email_otp_missing_settings()
    })


@app.post("/auth/email/send")
def send_email_otp():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "A valid email address is required."}), 400

    email_input = data.get("email")
    if not isinstance(email_input, str):
        return jsonify({"error": "Enter a valid email address."}), 400
    email_address = email_input.strip().lower()
    if (len(email_address) > 254 or
            not re.fullmatch(r"[^@\s]{1,64}@[^@\s.]+(?:\.[^@\s.]+)+", email_address)):
        return jsonify({"error": "Enter a valid email address."}), 400
    setup_error = email_otp_setup_error()
    if setup_error:
        return jsonify({"error": setup_error}), 503

    try:
        database = get_firestore_client()
        ip_address = request.remote_addr or "unknown"
        if not consume_email_otp_rate_limit(database, f"email:{email_address}", 3):
            return jsonify({"error": "Too many codes requested. Try again in 15 minutes."}), 429
        if not consume_email_otp_rate_limit(database, f"ip:{ip_address}", 12):
            return jsonify({"error": "Too many codes requested from this network. Try again later."}), 429

        challenge_id = secrets.token_urlsafe(24)
        code = f"{secrets.randbelow(1_000_000):06d}"
        otp_secret = os.environ["EMAIL_OTP_SECRET"].encode("utf-8")
        otp_digest = hmac.new(
            otp_secret,
            f"{challenge_id}:{email_address}:{code}".encode("utf-8"),
            hashlib.sha256
        ).hexdigest()
        now = datetime.now(timezone.utc)
        challenge_ref = database.collection(EMAIL_OTP_COLLECTION).document(challenge_id)
        challenge_ref.create({
            "email": email_address,
            "otp_hash": otp_digest,
            "attempts": 0,
            "consumed": False,
            "created_at": now,
            "expires_at": now + EMAIL_OTP_LIFETIME
        })

        try:
            send_email_otp_message(email_address, code)
        except (smtplib.SMTPException, OSError, ValueError):
            logger.exception("Could not deliver a sign-in code.")
            challenge_ref.update({"consumed": True})
            return jsonify({
                "error": (
                    "Email delivery failed. Check the server's SMTP settings "
                    "and email provider's app password, then try again."
                )
            }), 503

        return jsonify({
            "challengeId": challenge_id,
            "message": "If this address can receive email, a sign-in code has been sent."
        })
    except (firebase_exceptions.FirebaseError, GoogleAPICallError,
            GoogleAuthError, RuntimeError, ValueError):
        logger.exception("Email sign-in is unavailable.")
        return jsonify({
            "error": (
                "Firebase Admin or Firestore is unavailable. Check the server "
                "credentials, project access, and Firestore database."
            )
        }), 503


@app.post("/auth/email/verify")
def verify_email_otp():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Enter the verification code."}), 400

    challenge_id = data.get("challengeId", "")
    code = data.get("code", "")
    if (not isinstance(challenge_id, str) or
            not re.fullmatch(r"[A-Za-z0-9_-]{20,100}", challenge_id) or
            not isinstance(code, str) or
            not re.fullmatch(r"\d{6}", code)):
        return jsonify({"error": "Enter a valid 6-digit verification code."}), 400
    setup_error = email_otp_setup_error()
    if setup_error:
        return jsonify({"error": setup_error}), 503

    try:
        database = get_firestore_client()
        firebase_app = get_firebase_app()
        challenge_ref = database.collection(EMAIL_OTP_COLLECTION).document(challenge_id)
        transaction = database.transaction()

        @firestore.transactional
        def consume_challenge(transaction):
            snapshot = challenge_ref.get(transaction=transaction)
            if not snapshot.exists:
                return None, "invalid"

            challenge = snapshot.to_dict()
            now = datetime.now(timezone.utc)
            if challenge.get("consumed"):
                return None, "invalid"
            if challenge.get("expires_at") <= now:
                transaction.update(challenge_ref, {"consumed": True})
                return None, "expired"
            if challenge.get("attempts", 0) >= EMAIL_OTP_MAX_ATTEMPTS:
                transaction.update(challenge_ref, {"consumed": True})
                return None, "locked"

            expected_hash = hmac.new(
                os.environ["EMAIL_OTP_SECRET"].encode("utf-8"),
                f"{challenge_id}:{challenge['email']}:{code}".encode("utf-8"),
                hashlib.sha256
            ).hexdigest()
            if not hmac.compare_digest(challenge["otp_hash"], expected_hash):
                transaction.update(challenge_ref, {"attempts": challenge.get("attempts", 0) + 1})
                return None, "invalid"

            transaction.update(challenge_ref, {"consumed": True})
            return challenge["email"], "verified"

        email_address, result = consume_challenge(transaction)
        if result == "expired":
            return jsonify({"error": "That code has expired. Request a new one."}), 400
        if result == "locked":
            return jsonify({"error": "Too many incorrect codes. Request a new one."}), 429
        if result != "verified":
            return jsonify({"error": "That code is invalid. Check it or request a new one."}), 400

        try:
            user = firebase_auth.get_user_by_email(email_address, app=firebase_app)
        except firebase_auth.UserNotFoundError:
            try:
                user = firebase_auth.create_user(
                    email=email_address,
                    email_verified=True,
                    app=firebase_app
                )
            except firebase_auth.EmailAlreadyExistsError:
                user = firebase_auth.get_user_by_email(email_address, app=firebase_app)

        if not user.email_verified:
            user = firebase_auth.update_user(
                user.uid,
                email_verified=True,
                app=firebase_app
            )
        custom_token = firebase_auth.create_custom_token(user.uid, app=firebase_app)
        return jsonify({"token": custom_token.decode("utf-8")})
    except (firebase_exceptions.FirebaseError, GoogleAPICallError,
            GoogleAuthError, RuntimeError, ValueError):
        logger.exception("Email code verification is unavailable.")
        return jsonify({
            "error": (
                "Firebase Admin or Firestore is unavailable. Check the server "
                "credentials, project access, and Firestore database."
            )
        }), 503


@app.get("/style.css")
@app.get("/script.js")
@app.get("/auth.js")
@app.get("/smart_scheduler_ui.js")
@app.get("/gmail_ui.js")
@app.get("/R.png")
@app.get("/mic.svg")
def public_asset():
    filename = request.path.lstrip("/")
    return send_from_directory(Path(__file__).parent, filename)


def _fetch_live_weather_context(user_message: str, lat=None, lon=None) -> str | None:
    """Fetches live OpenWeather context only when genuinely asking about weather."""
    if not OPENWEATHER_API_KEY:
        return None
    msg_lower = (user_message or "").lower()
    if not re.search(r"\b(weather|temperature|forecast|humidity|rain(?:ing|fall)?|climate\s+in)\b", msg_lower):
        return None
    # Skip technical phrases like "hot reload" or "cold start"
    if re.search(r"\b(hot\s+reload|cold\s+start|temperature\s+parameter|sampling\s+temperature)\b", msg_lower):
        return None

    city = None
    city_match = re.search(r"\bin\s+([a-zA-Z][a-zA-Z\s,.-]{1,40}?)(?:[?.!]|$|\s+(?:today|right now|now|tomorrow))", user_message, re.I)
    if city_match:
        city = city_match.group(1).strip().title()

    try:
        if city:
            url = f"https://api.openweathermap.org/data/2.5/weather?q={city}&appid={OPENWEATHER_API_KEY}&units=metric"
        elif lat is not None and lon is not None:
            url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={OPENWEATHER_API_KEY}&units=metric"
        else:
            url = f"https://api.openweathermap.org/data/2.5/weather?q=Vellore&appid={OPENWEATHER_API_KEY}&units=metric"

        resp = requests.get(url, timeout=8)
        weather_data = resp.json()
        if weather_data.get("cod") == 200:
            loc = weather_data.get("name", city or "user's area")
            temp = weather_data["main"]["temp"]
            feels = weather_data["main"]["feels_like"]
            hum = weather_data["main"]["humidity"]
            desc = weather_data["weather"][0]["description"].title()
            wind = weather_data["wind"]["speed"]
            return (
                f"Live OpenWeather Data for {loc}: Temperature {temp}°C "
                f"(feels like {feels}°C), Condition: {desc}, Humidity: {hum}%, Wind: {wind} m/s."
            )
    except Exception:
        logger.debug("Live weather lookup skipped.")
    return None


@app.get("/api/chat/history")
@require_firebase_user
def get_persistent_chat_history():
    uid = _current_uid()
    store = load_user_chat_store(uid, firestore_getter=get_firestore_client)
    return jsonify({
        "activeSessionId": store.get("activeSessionId"),
        "awaitingNewChat": bool(store.get("awaitingNewChat", False)),
        "sessions": store.get("sessions") or [],
        "userFactsCount": len(store.get("userFacts") or []),
        "chatgptConfigured": bool(resolve_openai_api_key()),
    })


@app.post("/api/chat/session/new")
@require_firebase_user
def start_persistent_new_chat():
    """
    Marks that the user opened a clean New Chat view while preserving all past
    sessions and cross-conversation personal memory.
    """
    uid = _current_uid()
    store = load_user_chat_store(uid, firestore_getter=get_firestore_client)
    store["activeSessionId"] = None
    store["awaitingNewChat"] = True
    saved = save_user_chat_store(uid, store, firestore_getter=get_firestore_client)
    return jsonify({
        "activeSessionId": None,
        "awaitingNewChat": True,
        "sessions": saved.get("sessions") or [],
    })


@app.post("/api/chat/session/select")
@require_firebase_user
def select_persistent_chat_session():
    uid = _current_uid()
    data = request.get_json(silent=True) or {}
    target_id = str(data.get("sessionId") or "").strip()
    store = load_user_chat_store(uid, firestore_getter=get_firestore_client)
    selected = next((s for s in (store.get("sessions") or []) if s.get("id") == target_id), None)
    if not selected:
        return jsonify({"error": "Session not found."}), 404

    store["activeSessionId"] = selected["id"]
    store["awaitingNewChat"] = False
    save_user_chat_store(uid, store, firestore_getter=get_firestore_client)
    return jsonify({
        "activeSessionId": selected["id"],
        "session": selected,
    })


@app.post("/api/chat/session/append")
@require_firebase_user
def append_turn_to_persistent_session():
    """
    Persists inline agent turns (such as calendar/timetable sync or cricket replies)
    into the same continuous chat session.
    """
    uid = _current_uid()
    data = request.get_json(silent=True) or {}
    user_msg = str(data.get("userMessage") or "").strip()
    assistant_msg = str(data.get("assistantReply") or "").strip()
    requested_sid = str(data.get("sessionId") or "").strip() or None
    provider = str(data.get("provider") or "ayron-agent")[:32]
    if not user_msg or not assistant_msg:
        return jsonify({"error": "Both userMessage and assistantReply are required."}), 400

    store = load_user_chat_store(uid, firestore_getter=get_firestore_client)
    session = resolve_or_prepare_session(store, requested_session_id=requested_sid)
    record_turn_in_store(store, session, user_msg, assistant_msg, provider=provider)
    saved = save_user_chat_store(uid, store, firestore_getter=get_firestore_client)
    return jsonify({
        "sessionId": session["id"],
        "sessionTitle": session["title"],
        "sessions": saved.get("sessions") or [],
    })


@app.delete("/api/chat/history")
@require_firebase_user
def clear_persistent_chat_history():
    uid = _current_uid()
    store = load_user_chat_store(uid, firestore_getter=get_firestore_client)
    store["sessions"] = []
    store["activeSessionId"] = None
    store["awaitingNewChat"] = True
    if request.args.get("clearFacts") == "true":
        store["userFacts"] = []
    save_user_chat_store(uid, store, firestore_getter=get_firestore_client)
    return jsonify({"cleared": True})


@app.route("/chat", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def chat():
    data = request.get_json(silent=True) or {}
    user_message = str(data.get("message") or "").strip()
    if not user_message:
        return jsonify({"error": "Please enter a message."}), 400

    requested_session_id = str(data.get("sessionId") or "").strip() or None
    client_history = data.get("history") if isinstance(data.get("history"), list) else []
    think_mode = bool(data.get("think", False))
    openai_override = request.headers.get("X-OpenAI-Api-Key", "").strip() or None

    uid = _current_uid()
    store = load_user_chat_store(uid, firestore_getter=get_firestore_client)
    session = resolve_or_prepare_session(
        store,
        requested_session_id=requested_session_id,
        client_history=client_history,
    )
    session_messages = session.get("messages") or []

    historical_context = retrieve_relevant_history(
        store=store,
        current_session_id=session["id"],
        user_prompt=user_message,
        recent_active_messages=session_messages,
    )
    weather_context = _fetch_live_weather_context(
        user_message,
        lat=data.get("lat"),
        lon=data.get("lon"),
    )

    system_parts = [
        (
            "You are Ayron, an intelligent, personalized AI assistant integrated with ChatGPT "
            "and created by Rupayan Chattaraj. Maintain a continuous, natural conversation "
            "within the active session. Use relevant context from the user's previous "
            "conversations and persistent profile when helpful so your answers feel tailored, "
            "accurate, and context-aware without needlessly announcing that you checked memory. "
            "Keep answers clear and concise unless the user asks for depth."
        )
    ]
    if think_mode:
        system_parts.append(
            "Think carefully through edge cases and trade-offs, and present a clear, "
            "well-structured answer. Do not expose private chain-of-thought."
        )
    if historical_context:
        system_parts.append(historical_context)
    if weather_context:
        system_parts.append(
            f"{weather_context}\nUse these live weather metrics directly to answer the user accurately."
        )

    try:
        result = generate_chatgpt_reply(
            system_prompt="\n\n".join(system_parts),
            session_messages=session_messages,
            user_message=user_message,
            think_mode=think_mode,
            openai_key_override=openai_override,
            groq_client_getter=get_groq_client,
            groq_model=GROQ_MODEL,
        )
    except Exception as exc:
        logger.exception("Chat request failed.")
        return jsonify({"error": str(exc)}), 500

    record_turn_in_store(
        store=store,
        session=session,
        user_message=user_message,
        assistant_reply=result["reply"],
        provider=result["provider"],
    )
    saved = save_user_chat_store(uid, store, firestore_getter=get_firestore_client)

    return jsonify({
        "reply": result["reply"],
        "sessionId": session["id"],
        "sessionTitle": session["title"],
        "provider": result["provider"],
        "model": result["model"],
        "sessionsCount": len(saved.get("sessions") or []),
    })

@app.route("/cricket-score", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def cricket_score():
    data = request.get_json()
    message = (data.get("message") or "").strip()

    system_prompt = (
        "You are Ayron. You do NOT have access to live or real-time "
        "sports scores. If asked about a live score, current match, or "
        "recent result, clearly say you can't provide live scores and "
        "suggest the user check a live source like Cricbuzz, ESPNcricinfo, "
        "or Google. Do not guess or invent scores, team names, or results."
    )

    try:
        reply = ask_groq(system_prompt, message)
    except Exception:
        return jsonify({"error": "Something went wrong."}), 500

    return jsonify({"reply": reply})
@app.route("/resume-analyze", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def resume_analyze():
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"error": "No file selected"}), 400

    try:
        text = extract_pdf_text(file)
    except Exception:
        return jsonify({"error": "Could not read the PDF"}), 400

    if not text.strip():
        return jsonify({"error": "No readable text found in that PDF"}), 400

    system_prompt = (
        "You are an expert resume reviewer. Analyze the resume text and give "
        "structured feedback covering: overall impression, strengths, "
        "weaknesses, formatting/ATS issues, and 3-5 concrete improvement "
        "suggestions. Be concise and actionable."
    )

    try:
        reply = ask_groq(system_prompt, text[:6000])
    except Exception:
        return jsonify({"error": "AI analysis failed"}), 500

    return jsonify({"reply": reply})


@app.route("/notes-summarize", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def notes_summarize():
    data = request.get_json()
    notes = (data.get("text") or "").strip()

    if not notes:
        return jsonify({"error": "No text provided"}), 400

    system_prompt = (
        "You summarize study notes into clear, well-organized bullet points, "
        "highlighting key concepts and definitions. Use short headings where "
        "it helps readability."
    )

    try:
        reply = ask_groq(system_prompt, notes[:8000])
    except Exception:
        return jsonify({"error": "Summarization failed"}), 500

    return jsonify({"reply": reply})


@app.route("/code-review", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def code_review():
    data = request.get_json()
    code = (data.get("code") or "").strip()
    language = (data.get("language") or "").strip()

    if not code:
        return jsonify({"error": "No code provided"}), 400

    system_prompt = (
        "You are a senior software engineer performing a code review. Review "
        "the given code for bugs, readability, performance, and best "
        "practices. List issues clearly and suggest improved snippets where "
        "relevant. Be concise but thorough."
    )
    user_prompt = f"Language: {language or 'unspecified'}\n\nCode:\n{code[:8000]}"

    try:
        reply = ask_groq(system_prompt, user_prompt)
    except Exception:
        return jsonify({"error": "Code review failed"}), 500

    return jsonify({"reply": reply})


@app.route("/email-write", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def email_write():
    data = request.get_json()
    details = (data.get("details") or "").strip()
    tone = (data.get("tone") or "Professional").strip()

    if not details:
        return jsonify({"error": "No details provided"}), 400

    system_prompt = (
        f"You write clear, well-structured emails in a {tone.lower()} tone. "
        "Include an appropriate subject line and sign-off. Return the email "
        "ready to send, with no extra commentary."
    )

    try:
        reply = ask_groq(system_prompt, details[:4000])
    except Exception:
        return jsonify({"error": "Email generation failed"}), 500

    return jsonify({"reply": reply})


@app.route("/study-planner", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def study_planner():
    data = request.get_json()
    subject = (data.get("subject") or "").strip()
    duration = (data.get("duration") or "").strip()
    goal = (data.get("goal") or "").strip()

    if not subject:
        return jsonify({"error": "No subject provided"}), 400

    system_prompt = (
        "You are a study planning assistant. Create a structured, day-by-day "
        "or week-by-week study plan based on the subject, timeframe, and "
        "goal given. Keep it realistic and organized under clear headings."
    )
    user_prompt = (
        f"Subject: {subject}\n"
        f"Timeframe: {duration or 'not specified'}\n"
        f"Goal: {goal or 'not specified'}"
    )

    try:
        reply = ask_groq(system_prompt, user_prompt)
    except Exception:
        return jsonify({"error": "Planner generation failed"}), 500

    return jsonify({"reply": reply})


@app.route("/quiz-generate", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def quiz_generate():
    data = request.get_json()
    topic = (data.get("topic") or "").strip()
    count = data.get("count", "5")
    difficulty = (data.get("difficulty") or "Medium").strip()

    if not topic:
        return jsonify({"error": "No topic provided"}), 400

    system_prompt = (
        "You generate multiple-choice quizzes. Respond ONLY with valid JSON, "
        "no preamble, no markdown fences, in exactly this shape: "
        '{"questions": [{"question": "...", "options": ["...", "...", "...", "..."], '
        '"answer": "..."}]}. The "answer" value must exactly match one of the options.'
    )
    user_prompt = f"Topic: {topic}\nNumber of questions: {count}\nDifficulty: {difficulty}"

    try:
        raw = ask_groq(system_prompt, user_prompt)
        cleaned = raw.replace("```json", "").replace("```", "").strip()
        quiz = json.loads(cleaned)
    except Exception:
        return jsonify({"error": "Quiz generation failed"}), 500

    return jsonify(quiz)


@app.route("/pdf-upload", methods=["POST"])
@require_firebase_user
def pdf_upload():
    if "file" not in request.files:
        return jsonify({"error": "No file uploaded"}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"error": "No file selected"}), 400

    try:
        text = extract_pdf_text(file)
    except Exception:
        return jsonify({"error": "Could not read the PDF"}), 400

    if not text.strip():
        return jsonify({"error": "No readable text found in that PDF"}), 400

    return jsonify({"text": text[:15000]})


@app.route("/pdf-chat", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def pdf_chat():
    data = request.get_json()
    context = (data.get("context") or "").strip()
    question = (data.get("question") or "").strip()

    if not context or not question:
        return jsonify({"error": "Missing document context or question"}), 400

    system_prompt = (
        "Answer the user's question using only the provided document "
        "context. If the answer isn't in the document, say so clearly "
        "instead of guessing."
    )
    user_prompt = f"Document:\n{context[:12000]}\n\nQuestion: {question}"

    try:
        reply = ask_groq(system_prompt, user_prompt)
    except Exception:
        return jsonify({"error": "PDF chat failed"}), 500

    return jsonify({"reply": reply})


@app.route("/translate", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def translate():
    data = request.get_json()
    text = (data.get("text") or "").strip()
    target_language = (data.get("target_language") or "").strip()

    if not text or not target_language:
        return jsonify({"error": "Missing text or target language"}), 400

    system_prompt = (
        "You are a professional translator. Translate the given text "
        "accurately into the target language, preserving tone and meaning. "
        "Return only the translated text, with no extra commentary."
    )
    user_prompt = f"Translate to {target_language}:\n\n{text[:4000]}"

    try:
        reply = ask_groq(system_prompt, user_prompt)
    except Exception:
        return jsonify({"error": "Translation failed"}), 500

    return jsonify({"reply": reply})


@app.route("/grammar-check", methods=["POST"])
@require_firebase_user
@require_groq_api_key
def grammar_check():
    data = request.get_json()
    text = (data.get("text") or "").strip()

    if not text:
        return jsonify({"error": "No text provided"}), 400

    system_prompt = (
        "You proofread text for grammar, spelling, punctuation, and clarity. "
        "Return the corrected version first under a 'Corrected:' heading, "
        "then a short bullet list of the key issues fixed under a "
        "'Changes:' heading."
    )

    try:
        reply = ask_groq(system_prompt, text[:4000])
    except Exception:
        return jsonify({"error": "Grammar check failed"}), 500

    return jsonify({"reply": reply})


@app.post("/api/scheduled-task/run")
@require_firebase_user
@require_groq_api_key
def run_scheduled_task():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid scheduled task payload."}), 400

    title = str(data.get("title") or "Scheduled Routine").strip()[:120]
    prompt = str(data.get("prompt") or "").strip()[:4000]
    mode = str(data.get("mode") or "assistant").strip().lower()
    cadence_label = str(data.get("cadenceLabel") or "Scheduled run").strip()[:120]

    if not prompt:
        return jsonify({"error": "Provide task instructions before running."}), 400

    used_web = False
    web_context = ""
    if mode == "web" and os.getenv("TAVILY_API_KEY"):
        try:
            results = search_web(prompt[:400], search_depth="fast", max_results=5)
            if results:
                used_web = True
                web_context = "\n\n".join(
                    f"- {item['title']} ({item['url']}): {item['content'][:600]}"
                    for item in results
                )
        except Exception:
            logger.warning("Scheduled task web lookup fell back to model knowledge.")

    now_ist = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime(
        "%a, %b %d, %Y · %I:%M %p IST"
    )
    system_prompt = (
        "You are Ayron Autonomous Routine Engine executing a scheduled user workflow. "
        "Deliver a crisp, structured, immediately useful briefing in Markdown with clear "
        "headings and actionable bullet points. Avoid filler greetings."
    )
    if mode == "think":
        system_prompt += (
            " Reason thoroughly through priorities, structure, and next steps, "
            "and present a high-clarity analytical output without exposing private chain-of-thought."
        )
    elif used_web:
        system_prompt += (
            " Ground your briefing in the live web sources provided below and cite "
            "key items with markdown links."
        )

    user_payload = (
        f"Routine Title: {title}\n"
        f"Schedule Cadence: {cadence_label}\n"
        f"Execution Timestamp: {now_ist}\n\n"
        f"Task Specification:\n{prompt}"
    )
    if web_context:
        user_payload += f"\n\nLive Web Sources:\n{web_context}"

    try:
        reply = ask_groq(system_prompt, user_payload)
    except Exception:
        logger.exception("Scheduled task execution failed.")
        return jsonify({"error": "Scheduled routine execution failed. Please try again."}), 500

    return jsonify({
        "reply": reply,
        "executedAt": datetime.now(timezone.utc).isoformat(),
        "usedWebSearch": used_web,
    })


# ============================================================================
# AI-POWERED SMART SCHEDULER (GEMINI API + GOOGLE OAUTH + GOOGLE CALENDAR API)
# ============================================================================

def _current_uid() -> str:
    claims = getattr(request, "firebase_user", None) or {}
    return str(claims.get("uid") or "")


def _resolve_request_gemini_key() -> str | None:
    header_key = request.headers.get("X-Gemini-Api-Key", "").strip()
    return resolve_gemini_api_key(header_key or None)


def _resolve_request_calendar_token() -> str | None:
    header_token = request.headers.get("X-Google-Access-Token", "").strip()
    return resolve_valid_google_access_token(
        _current_uid(),
        header_access_token=header_token or None,
        firestore_getter=get_firestore_client,
    )


@app.get("/api/smart-scheduler/config")
@require_firebase_user
def smart_scheduler_config():
    uid = _current_uid()
    stored_cal = load_user_calendar_tokens(uid, firestore_getter=get_firestore_client) or {}
    valid_token = _resolve_request_calendar_token()
    host_only = request.host.split(":", 1)[0].lower()
    is_local = (
        request.remote_addr in ("127.0.0.1", "::1")
        and host_only in ("127.0.0.1", "localhost")
    )
    return jsonify({
        "geminiConfigured": bool(resolve_gemini_api_key()),
        "geminiDefaultModel": (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODELS[0]).strip(),
        "availableFreeModels": DEFAULT_GEMINI_MODELS,
        "serverGoogleOAuthConfigured": server_google_oauth_configured(),
        "googleRedirectUri": get_google_redirect_uri(request.url_root),
        "calendarConnected": bool(valid_token),
        "calendarEmail": stored_cal.get("calendar_email"),
        "hasRefreshToken": bool(stored_cal.get("refresh_token")),
        "canSaveLocalEnvKey": is_local,
    })


@app.post("/api/smart-scheduler/save-local-key")
@require_firebase_user
def smart_scheduler_save_local_key():
    host_only = request.host.split(":", 1)[0].lower()
    if request.remote_addr not in ("127.0.0.1", "::1") or host_only not in ("127.0.0.1", "localhost"):
        return jsonify({
            "error": "Saving keys to .env is only allowed on localhost. Set GEMINI_API_KEY in your host's environment variables."
        }), 403

    data = request.get_json(silent=True) or {}
    api_key = str(data.get("apiKey") or "").strip()
    if not api_key or len(api_key) < 20 or len(api_key) > 160 or any(ch.isspace() for ch in api_key):
        return jsonify({"error": "Enter a valid Google AI Studio Gemini API key."}), 400

    os.environ["GEMINI_API_KEY"] = api_key
    try:
        set_key(str(env_path), "GEMINI_API_KEY", api_key)
    except OSError:
        logger.warning("Could not persist GEMINI_API_KEY to .env; active in current process.")

    return jsonify({"saved": True, "geminiConfigured": True})


@app.post("/api/calendar/oauth/start")
@require_firebase_user
def google_calendar_oauth_start():
    uid = _current_uid()
    if server_google_oauth_configured():
        redirect_uri = get_google_redirect_uri(request.url_root)
        auth_url = build_google_oauth_authorize_url(uid, redirect_uri)
        return jsonify({
            "mode": "server_oauth",
            "authUrl": auth_url,
            "redirectUri": redirect_uri,
        })
    return jsonify({
        "mode": "firebase_popup",
        "message": "Using Firebase Google Sign-In OAuth popup for Google Calendar access.",
    })


@app.get("/api/calendar/oauth/callback")
def google_calendar_oauth_callback():
    oauth_error = request.args.get("error")
    if oauth_error:
        return redirect("/?gcal=denied")

    code = request.args.get("code", "").strip()
    state = request.args.get("state", "").strip()
    if not code or not state:
        return redirect("/?gcal=invalid")

    try:
        state_data = verify_oauth_state_token(state)
        uid = str(state_data.get("uid") or "")
        code_verifier = str(state_data.get("cv") or "")
        if not uid or not code_verifier:
            raise ValueError("Missing OAuth state claims.")

        redirect_uri = get_google_redirect_uri(request.url_root)
        token_data = exchange_oauth_code_for_tokens(code, code_verifier, redirect_uri)
        save_user_calendar_tokens(uid, token_data, firestore_getter=get_firestore_client)
        return redirect("/?gcal=connected")
    except (requests.RequestException, ValueError, KeyError):
        logger.exception("Google Calendar OAuth callback failed.")
        return redirect("/?gcal=error")


@app.post("/api/calendar/token-sync")
@require_firebase_user
def google_calendar_token_sync():
    data = request.get_json(silent=True) or {}
    access_token = str(data.get("accessToken") or "").strip()
    calendar_email = str(data.get("email") or "").strip() or None
    expires_in = int(data.get("expiresIn") or 3400)
    if not access_token:
        return jsonify({"error": "Missing Google OAuth access token."}), 400

    now_ts = int(datetime.now(timezone.utc).timestamp())
    save_user_calendar_tokens(
        _current_uid(),
        {
            "access_token": access_token,
            "expires_at": now_ts + max(300, min(3600, expires_in)),
            "calendar_email": calendar_email,
        },
        firestore_getter=get_firestore_client,
    )
    return jsonify({"connected": True, "calendarEmail": calendar_email})


@app.post("/api/calendar/disconnect")
@require_firebase_user
def google_calendar_disconnect():
    clear_user_calendar_tokens(_current_uid(), firestore_getter=get_firestore_client)
    gmail.clear_state(_current_uid(), firestore_getter=get_firestore_client)
    return jsonify({"connected": False})


# ----------------------------------------------------------------------------
# Gmail smart notifications
# ----------------------------------------------------------------------------

def _tz_from(data):
    try:
        offset = int(data.get("utcOffsetMinutes") if data.get("utcOffsetMinutes") is not None else 330)
    except (TypeError, ValueError):
        offset = 330
    return offset, str(data.get("timezone") or "Asia/Kolkata")


@app.get("/api/gmail/status")
@require_firebase_user
def gmail_status():
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"connected": False, "calendarConnected": False})
    try:
        profile = gmail.gmail_profile(token)
    except PermissionError:
        return jsonify({"connected": False, "calendarConnected": True, "needsGmailScope": True})
    except requests.RequestException:
        return jsonify({"connected": False, "calendarConnected": True, "error": "Gmail is unreachable right now."})
    stored = load_user_calendar_tokens(_current_uid(), firestore_getter=get_firestore_client) or {}
    return jsonify({
        "connected": True,
        "calendarConnected": True,
        "email": profile.get("emailAddress"),
        "persistent": bool(stored.get("refresh_token")),
    })


@app.get("/api/gmail/notifications")
@require_firebase_user
def gmail_cached_notifications():
    state = gmail.load_state(_current_uid(), firestore_getter=get_firestore_client)
    return jsonify({"notifications": gmail.public_notifications(state), "lastScanAt": state.get("lastScanAt", 0)})


def _auto_add_events(uid, token, state, ids, tz_name):
    added = 0
    for mid in ids:
        item = state["insights"].get(mid) or {}
        if mid in (state.get("added") or {}) or item.get("category") not in gmail.EVENT_CATEGORIES:
            continue
        event = gmail.build_calendar_event(item)
        if not event:
            continue
        try:
            res = sync_rich_events_to_google_calendar(access_token=token, events_to_create=[event], timezone_name=tz_name)
        except PermissionError:
            break
        if res["syncedEvents"]:
            gmail.mark_added(uid, mid, res["syncedEvents"][0].get("htmlLink") or "added", firestore_getter=get_firestore_client)
            added += 1
    return added


@app.post("/api/gmail/scan")
@require_firebase_user
def gmail_scan():
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Google to scan Gmail.", "needsAuth": True}), 401
    data = request.get_json(silent=True) or {}
    offset, tz_name = _tz_from(data)
    uid = _current_uid()
    try:
        result = gmail.scan_inbox(
            uid, token,
            gemini_key=_resolve_request_gemini_key(),
            utc_offset_minutes=offset,
            timezone_name=tz_name,
            days=int(data.get("days") or 3),
            model=str(data.get("model") or "").strip() or None,
            firestore_getter=get_firestore_client,
        )
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True}), 401
    except requests.RequestException:
        logger.exception("Gmail scan failed.")
        return jsonify({"error": "Could not reach Gmail right now."}), 502

    added = 0
    if data.get("autoAddCalendar"):
        added = _auto_add_events(uid, token, result["state"], result["newIds"], tz_name)
    state = gmail.load_state(uid, firestore_getter=get_firestore_client)
    items = gmail.public_notifications(state)
    return jsonify({
        "notifications": items,
        "newIds": result["newIds"],
        "autoAddedCount": added,
        "summary": gmail.summarize_markdown(items, added),
    })


@app.post("/api/gmail/dismiss")
@require_firebase_user
def gmail_dismiss():
    mid = str((request.get_json(silent=True) or {}).get("id") or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", mid):
        return jsonify({"error": "Invalid email id."}), 400
    gmail.dismiss(_current_uid(), mid, firestore_getter=get_firestore_client)
    return jsonify({"dismissed": True})


@app.post("/api/gmail/add-to-calendar")
@require_firebase_user
def gmail_add_to_calendar():
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Google first.", "needsAuth": True}), 401
    data = request.get_json(silent=True) or {}
    mid = str(data.get("id") or "")
    uid = _current_uid()
    state = gmail.load_state(uid, firestore_getter=get_firestore_client)
    item = state["insights"].get(mid)
    if not item:
        return jsonify({"error": "Email not found. Refresh notifications."}), 404
    _, tz_name = _tz_from(data)
    event = gmail.build_calendar_event(
        item,
        start_iso=str(data.get("startIso") or "") or None,
        end_iso=str(data.get("endIso") or "") or None,
        title=str(data.get("title") or "") or None,
    )
    if not event:
        return jsonify({"error": "No date found in this email. Pick a date and time.", "needsDate": True}), 422
    try:
        res = sync_rich_events_to_google_calendar(access_token=token, events_to_create=[event], timezone_name=tz_name)
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True}), 401
    if not res["syncedEvents"]:
        return jsonify({"error": (res["errors"] or ["Could not add event."])[0]}), 502
    link = res["syncedEvents"][0].get("htmlLink") or ""
    gmail.mark_added(uid, mid, link, firestore_getter=get_firestore_client)
    return jsonify({"added": True, "htmlLink": link, "title": event["title"]})


@app.post("/api/gmail/draft-reply")
@require_firebase_user
def gmail_draft_reply():
    data = request.get_json(silent=True) or {}
    mid = str(data.get("id") or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", mid):
        return jsonify({"error": "Invalid email id."}), 400

    uid = _current_uid()
    state = gmail.load_state(uid, firestore_getter=get_firestore_client)
    item = (state.get("insights") or {}).get(mid)
    if not item:
        return jsonify({"error": "Email not found. Refresh notifications."}), 404

    save_to_gmail = bool(data.get("saveToGmail", False))
    draft_text = str(data.get("body") or "").strip()
    instructions = str(data.get("instructions") or "").strip()[:400]

    if not draft_text:
        draft_text = gmail.generate_reply_draft(
            item,
            instructions=instructions,
            gemini_key=_resolve_request_gemini_key(),
            fallback_llm=ask_groq if (os.getenv("OPENAI_API_KEY") or os.getenv("GROQ_API_KEY")) else None,
            model=str(data.get("model") or "").strip() or None,
        )

    if not save_to_gmail:
        return jsonify({"draft": draft_text, "savedToGmail": False})

    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Google first.", "needsAuth": True, "draft": draft_text}), 401

    try:
        created = gmail.create_gmail_draft(
            token,
            to_email=item.get("fromEmail") or "",
            subject=item.get("subject") or "Reply",
            body_text=draft_text,
            thread_id=item.get("threadId"),
            in_reply_to=item.get("messageIdHeader") or None,
        )
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True, "draft": draft_text}), 401
    except ValueError as exc:
        return jsonify({"error": str(exc), "draft": draft_text}), 400
    except requests.RequestException:
        logger.exception("Failed saving Gmail draft.")
        return jsonify({"error": "Could not save draft to Gmail right now.", "draft": draft_text}), 502

    return jsonify({
        "draft": draft_text,
        "savedToGmail": True,
        "draftId": created.get("draftId"),
        "gmailDraftUrl": created.get("gmailDraftUrl"),
    })


# ----------------------------------------------------------------------------
# Full Gmail Control + Mandatory Send Approval + Auto-Calendar Extraction APIs
# ----------------------------------------------------------------------------

@app.get("/api/gmail/messages")
@require_firebase_user
def gmail_list_messages_route():
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Gmail first.", "needsAuth": True}), 401

    query = request.args.get("q", "").strip()
    label = request.args.get("label", "INBOX").strip().upper()
    try:
        max_results = max(1, min(25, int(request.args.get("maxResults") or 12)))
    except ValueError:
        max_results = 12

    label_ids = None if query else ([label] if label and label != "ALL" else None)
    try:
        messages = list_recent_gmail_messages(
            access_token=token,
            query=query,
            label_ids=label_ids,
            max_results=max_results,
            include_full_body=True,
        )
        return jsonify({"messages": messages})
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True, "needsGmailScope": True}), 401
    except requests.RequestException:
        logger.exception("Failed listing Gmail messages.")
        return jsonify({"error": "Could not load Gmail inbox right now."}), 502


@app.get("/api/gmail/messages/<message_id>")
@require_firebase_user
def gmail_get_message_route(message_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", message_id):
        return jsonify({"error": "Invalid message ID."}), 400
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Gmail first.", "needsAuth": True}), 401
    try:
        msg = get_single_gmail_message(access_token=token, message_id=message_id)
        return jsonify({"message": msg})
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True, "needsGmailScope": True}), 401
    except requests.RequestException:
        logger.exception("Failed fetching Gmail message.")
        return jsonify({"error": "Could not read that email."}), 502


@app.post("/api/gmail/messages/<message_id>/action")
@require_firebase_user
def gmail_message_action_route(message_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,64}", message_id):
        return jsonify({"error": "Invalid message ID."}), 400
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Gmail first.", "needsAuth": True}), 401

    data = request.get_json(silent=True) or {}
    action = str(data.get("action") or "").strip().lower()
    if not action:
        return jsonify({"error": "Specify a Gmail action."}), 400

    try:
        res = execute_gmail_message_action(
            access_token=token,
            message_id=message_id,
            action=action,
        )
        return jsonify(res)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True, "needsGmailScope": True}), 401
    except requests.RequestException:
        logger.exception("Failed modifying Gmail message.")
        return jsonify({"error": "Could not apply that Gmail action. Reconnect Gmail with full modify permission."}), 502


@app.post("/api/gmail/prepare-send")
@require_firebase_user
def gmail_prepare_send_route():
    """
    Prepares a direct email or reply proposal with a signed user-approval token.
    Optionally drafts/refines the body with Gemini when `aiPrompt` is provided.
    Never transmits the email without a subsequent approved `/api/gmail/send` call.
    """
    uid = _current_uid()
    data = request.get_json(silent=True) or {}
    to_addr = str(data.get("to") or "").strip()
    cc_addr = str(data.get("cc") or "").strip()
    subject = str(data.get("subject") or "").strip()
    body = str(data.get("body") or "").strip()
    ai_prompt = str(data.get("aiPrompt") or "").strip()[:2000]
    thread_id = str(data.get("threadId") or "").strip() or None
    in_reply_to = str(data.get("inReplyTo") or "").strip() or None
    references = str(data.get("references") or "").strip() or None

    if ai_prompt and not body:
        item_stub = {
            "from": to_addr,
            "fromEmail": to_addr,
            "subject": subject or ai_prompt[:80],
            "summary": "",
            "bodyPreview": str(data.get("replyContext") or "")[:1200],
        }
        body = gmail.generate_reply_draft(
            item_stub,
            instructions=ai_prompt,
            gemini_key=_resolve_request_gemini_key(),
            fallback_llm=ask_groq if os.getenv("GROQ_API_KEY") else None,
        )
        if not subject:
            subject = ai_prompt[:64].strip().rstrip(".")

    return jsonify({
        "proposal": {
            "proposalId": f"mail-{secrets.token_hex(4)}",
            "to": to_addr,
            "cc": cc_addr,
            "subject": subject,
            "body": body,
            "threadId": thread_id,
            "inReplyTo": in_reply_to,
            "references": references,
            "requiresApproval": True,
            "approvalToken": issue_send_approval_token(uid),
        }
    })


@app.post("/api/gmail/save-draft")
@require_firebase_user
def gmail_save_direct_draft_route():
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Gmail first.", "needsAuth": True}), 401

    data = request.get_json(silent=True) or {}
    to_addr = str(data.get("to") or "").strip()
    cc_addr = str(data.get("cc") or "").strip() or None
    subject = str(data.get("subject") or "(No Subject)").strip()
    body = str(data.get("body") or "").strip()
    thread_id = str(data.get("threadId") or "").strip() or None
    in_reply_to = str(data.get("inReplyTo") or "").strip() or None
    references = str(data.get("references") or "").strip() or None

    if not to_addr:
        return jsonify({"error": "Enter a recipient email address (To) to save draft."}), 400

    try:
        res = create_gmail_draft(
            access_token=token,
            to=to_addr,
            cc=cc_addr,
            subject=subject,
            body=body,
            thread_id=thread_id,
            in_reply_to=in_reply_to,
            references=references,
        )
        return jsonify({"saved": True, **res})
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True, "needsGmailScope": True}), 401
    except requests.RequestException:
        logger.exception("Failed creating Gmail draft.")
        return jsonify({"error": "Could not save draft to Gmail right now."}), 502


@app.post("/api/gmail/send")
@require_firebase_user
def gmail_send_approved_route():
    """
    Transmits a direct email or reply ONLY when `approved: true` and a valid
    HMAC-signed `approvalToken` issued to this authenticated user are supplied.
    """
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Gmail before sending.", "needsAuth": True}), 401

    uid = _current_uid()
    data = request.get_json(silent=True) or {}
    approved = data.get("approved") is True
    approval_token = str(data.get("approvalToken") or "").strip()

    try:
        sent = send_approved_gmail_message(
            access_token=token,
            uid=uid,
            approved_by_user=approved,
            approval_token=approval_token,
            to=str(data.get("to") or "").strip(),
            cc=str(data.get("cc") or "").strip() or None,
            bcc=str(data.get("bcc") or "").strip() or None,
            subject=str(data.get("subject") or "").strip(),
            body=str(data.get("body") or ""),
            thread_id=str(data.get("threadId") or "").strip() or None,
            in_reply_to=str(data.get("inReplyTo") or "").strip() or None,
            references=str(data.get("references") or "").strip() or None,
        )
        return jsonify({"sent": True, **sent})
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except PermissionError as exc:
        err_text = str(exc)
        is_approval_err = "approval is required" in err_text.lower()
        return jsonify({
            "error": err_text,
            "needsAuth": not is_approval_err,
            "needsGmailScope": not is_approval_err,
        }), (403 if is_approval_err else 401)
    except requests.RequestException:
        logger.exception("Failed sending approved Gmail message.")
        return jsonify({
            "error": "Gmail send failed. Click 'Connect Gmail' to grant send permission and try again."
        }), 502


@app.post("/api/gmail/extract-to-calendar")
@require_firebase_user
def gmail_extract_to_calendar_route():
    """
    Extracts schedule/meeting/quiz/deadline events from a specific email (or recent inbox)
    and AUTOMATICALLY adds them to Google Calendar.
    """
    token = _resolve_request_calendar_token()
    if not token:
        return jsonify({"error": "Connect Gmail & Google Calendar first.", "needsAuth": True}), 401
    api_key = _resolve_request_gemini_key()
    if not api_key:
        return jsonify({"error": "Gemini API key is not configured.", "needsGeminiKey": True}), 503

    data = request.get_json(silent=True) or {}
    offset, tz_name = _tz_from(data)
    uid = _current_uid()
    message_id = str(data.get("messageId") or "").strip()

    try:
        if message_id:
            target_emails = [get_single_gmail_message(access_token=token, message_id=message_id)]
        else:
            target_emails = list_recent_gmail_messages(
                access_token=token,
                query=str(data.get("query") or "newer_than:7d -category:promotions -category:social"),
                max_results=10,
                include_full_body=True,
            )

        agent_res = run_gmail_workspace_agent(
            api_key=api_key,
            uid=uid,
            user_prompt="Extract all concrete meetings, interviews, classes, quizzes, exams, flights, or deadlines from these email(s) to add automatically to my Google Calendar.",
            recent_emails=target_emails,
            utc_offset_minutes=offset,
            timezone_name=tz_name,
            preferred_model=str(data.get("model") or "").strip() or None,
        )
        extracted_events = agent_res["extractedCalendarEvents"]
        if not extracted_events:
            return jsonify({
                "syncedEvents": [],
                "syncedCount": 0,
                "reply": agent_res["reply"] or "No concrete calendar dates/times were found in the selected email(s).",
            })

        sync_res = sync_rich_events_to_google_calendar(
            access_token=token,
            events_to_create=extracted_events,
            timezone_name=tz_name,
        )
        if message_id and sync_res["syncedEvents"]:
            gmail.mark_added(
                uid,
                message_id,
                sync_res["syncedEvents"][0].get("htmlLink") or "added",
                firestore_getter=get_firestore_client,
            )
        return jsonify({
            "syncedEvents": sync_res["syncedEvents"],
            "syncedCount": len(sync_res["syncedEvents"]),
            "errors": sync_res["errors"],
            "reply": agent_res["reply"],
        })
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True, "needsGmailScope": True}), 401
    except Exception:
        logger.exception("Failed extracting email event to Google Calendar.")
        return jsonify({"error": "Could not extract events from email right now."}), 500


@app.post("/api/gmail/agent")
@require_firebase_user
def gmail_conversational_agent_route():
    """
    Full conversational Gmail + Auto-Calendar + Approval controller for Home & Build chat
    and Gmail Command Center.
    - Reads/searches recent emails
    - Executes mailbox actions (star, archive, mark read/unread, trash)
    - Automatically adds detected email events to Google Calendar
    - Drafts direct emails & replies as Pending Approval Cards (NEVER sends without user click!)
    """
    api_key = _resolve_request_gemini_key()
    if not api_key:
        return jsonify({"error": "Gemini API key is required.", "needsGeminiKey": True}), 503

    uid = _current_uid()
    data = request.get_json(silent=True) or {}
    prompt = str(data.get("message") or "").strip()[:4000]
    query = str(data.get("query") or "").strip()
    auto_calendar = data.get("autoAddCalendar", True) is not False
    offset, tz_name = _tz_from(data)

    if not prompt:
        return jsonify({"error": "Enter a Gmail instruction or email prompt."}), 400

    token = _resolve_request_calendar_token()
    recent_emails = []
    gmail_connected = False
    needs_gmail_auth = False

    if token:
        try:
            recent_emails = list_recent_gmail_messages(
                access_token=token,
                query=query,
                label_ids=None if query else ["INBOX"],
                max_results=12,
                include_full_body=True,
            )
            gmail_connected = True
        except PermissionError:
            needs_gmail_auth = True
        except requests.RequestException:
            logger.warning("Could not prefetch recent emails in /api/gmail/agent.")
    else:
        needs_gmail_auth = True

    try:
        agent_out = run_gmail_workspace_agent(
            api_key=api_key,
            uid=uid,
            user_prompt=prompt,
            recent_emails=recent_emails,
            utc_offset_minutes=offset,
            timezone_name=tz_name,
            preferred_model=str(data.get("model") or "").strip() or None,
        )
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502
    except Exception:
        logger.exception("Gmail workspace agent failed.")
        return jsonify({"error": "Could not process that Gmail request right now."}), 500

    # Execute non-send mailbox mutations (star, mark_read, archive, trash, etc.) if connected
    executed_mutations = []
    mutation_errors = []
    if gmail_connected and token and agent_out["mailboxMutations"]:
        for mut in agent_out["mailboxMutations"]:
            mid = str(mut.get("message_id") or "").strip()
            act = str(mut.get("action") or "").strip()
            if not mid or not act:
                continue
            try:
                res = execute_gmail_message_action(access_token=token, message_id=mid, action=act)
                executed_mutations.append({
                    **res,
                    "subject": mut.get("subject_preview") or "",
                })
            except Exception as exc:
                mutation_errors.append(f"Could not {act} '{mut.get('subject_preview', mid)}': {exc}")

    # Automatically add extracted email events to Google Calendar when enabled & connected!
    synced_calendar_events = []
    calendar_errors = []
    extracted_cal = agent_out["extractedCalendarEvents"]
    if auto_calendar and token and extracted_cal:
        try:
            cal_res = sync_rich_events_to_google_calendar(
                access_token=token,
                events_to_create=extracted_cal,
                timezone_name=tz_name,
            )
            synced_calendar_events = cal_res["syncedEvents"]
            calendar_errors = cal_res["errors"]
        except PermissionError:
            calendar_errors.append("Reconnect Google Calendar permission to auto-add extracted events.")

    return jsonify({
        "intent": agent_out["intent"],
        "reply": agent_out["reply"],
        "gmailConnected": gmail_connected,
        "needsGmailAuth": needs_gmail_auth,
        "emailProposals": agent_out["emailProposals"],
        "executedMutations": executed_mutations,
        "calendarEvents": synced_calendar_events if synced_calendar_events else extracted_cal,
        "calendarSyncedCount": len(synced_calendar_events),
        "recentEmails": recent_emails[:8],
        "warnings": mutation_errors + calendar_errors,
        "modelUsed": agent_out["modelUsed"],
    })


@app.get("/api/calendar/events")
@require_firebase_user
def google_calendar_list_events():
    access_token = _resolve_request_calendar_token()
    if not access_token:
        return jsonify({
            "error": "Google Calendar is not connected. Click 'Connect Google Calendar' first.",
            "needsAuth": True,
        }), 401

    tz_name = request.args.get("tz", "UTC").strip() or "UTC"
    now_utc = datetime.now(timezone.utc)
    start_iso = request.args.get("start") or (now_utc - timedelta(hours=12)).isoformat()
    end_iso = request.args.get("end") or (now_utc + timedelta(days=8)).isoformat()

    try:
        events, calendar_meta = fetch_google_calendar_events(
            access_token=access_token,
            time_min_iso=start_iso,
            time_max_iso=end_iso,
            timezone_name=tz_name,
        )
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True}), 401
    except requests.RequestException:
        logger.exception("Failed fetching Google Calendar events.")
        return jsonify({"error": "Could not load Google Calendar events right now."}), 502

    return jsonify({"events": events, "calendar": calendar_meta})


@app.post("/api/smart-scheduler/parse")
@require_firebase_user
def smart_scheduler_parse():
    api_key = _resolve_request_gemini_key()
    if not api_key:
        return jsonify({
            "error": "Gemini API key is required. Paste your free Google AI Studio key in Smart Scheduler settings or set GEMINI_API_KEY in .env.",
            "needsGeminiKey": True,
        }), 503

    data = request.get_json(silent=True) or {}
    prompt_text = str(data.get("prompt") or "").strip()
    if not prompt_text or len(prompt_text) > 5000:
        return jsonify({"error": "Describe your tasks, priorities, or deadlines (up to 5,000 characters)."}), 400

    utc_offset = int(data.get("utcOffsetMinutes") if data.get("utcOffsetMinutes") is not None else 330)
    tz_name = str(data.get("timezone") or "Asia/Kolkata")
    model = str(data.get("model") or "").strip() or None

    try:
        result = parse_tasks_from_prompt(
            api_key=api_key,
            prompt_text=prompt_text,
            utc_offset_minutes=utc_offset,
            timezone_name=tz_name,
            preferred_model=model,
        )
        return jsonify(result)
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502
    except Exception:
        logger.exception("Smart scheduler prompt parsing failed.")
        return jsonify({"error": "Gemini could not parse that prompt right now. Please try again."}), 500


@app.post("/api/smart-scheduler/optimize")
@require_firebase_user
def smart_scheduler_optimize():
    api_key = _resolve_request_gemini_key()
    if not api_key:
        return jsonify({
            "error": "Gemini API key is required. Paste your free Google AI Studio key in Smart Scheduler settings or set GEMINI_API_KEY in .env.",
            "needsGeminiKey": True,
        }), 503

    data = request.get_json(silent=True) or {}
    prompt_text = str(data.get("prompt") or "").strip()[:5000]
    tasks_input = data.get("tasks") if isinstance(data.get("tasks"), list) else []
    preferences = data.get("preferences") if isinstance(data.get("preferences"), dict) else {}
    utc_offset = int(data.get("utcOffsetMinutes") if data.get("utcOffsetMinutes") is not None else 330)
    tz_name = str(data.get("timezone") or "Asia/Kolkata")
    model = str(data.get("model") or "").strip() or None
    auto_sync = bool(data.get("autoSyncCalendar", False))

    if not prompt_text and not [t for t in tasks_input if not t.get("completed")]:
        return jsonify({
            "error": "Enter a scheduling prompt or add at least one pending task to optimize."
        }), 400

    tz = build_tz(utc_offset)
    now_dt = datetime.now(tz)
    horizon = str(preferences.get("horizon") or "weekly").lower()
    horizon_days = 1 if horizon == "daily" else int(preferences.get("horizonDays") or 7)
    start_date_raw = str(preferences.get("startDate") or "").strip()
    try:
        start_d = datetime.fromisoformat(start_date_raw[:10]).date() if start_date_raw else now_dt.date()
    except ValueError:
        start_d = now_dt.date()
    if start_d < now_dt.date():
        start_d = now_dt.date()

    range_start = datetime(start_d.year, start_d.month, start_d.day, 0, 0, tzinfo=tz)
    range_end = range_start + timedelta(days=max(1, min(14, horizon_days)) + 1)

    # Fetch live Google Calendar events to guarantee zero conflicts
    existing_events = data.get("existingEvents") if isinstance(data.get("existingEvents"), list) else []
    calendar_checked = False
    calendar_warning = None
    access_token = _resolve_request_calendar_token()
    if access_token:
        try:
            existing_events, _ = fetch_google_calendar_events(
                access_token=access_token,
                time_min_iso=range_start.isoformat(),
                time_max_iso=range_end.isoformat(),
                timezone_name=tz_name,
            )
            calendar_checked = True
        except PermissionError as exc:
            calendar_warning = str(exc)
        except requests.RequestException:
            calendar_warning = "Could not refresh live Google Calendar events; used cached availability."

    try:
        plan = generate_optimized_timetable(
            api_key=api_key,
            prompt_text=prompt_text,
            tasks_input=tasks_input,
            existing_events=existing_events,
            preferences=preferences,
            utc_offset_minutes=utc_offset,
            timezone_name=tz_name,
            preferred_model=model,
            is_reschedule=False,
        )
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502
    except Exception:
        logger.exception("Smart scheduler optimization failed.")
        return jsonify({"error": "Could not generate optimized timetable right now. Please try again."}), 500

    synced_summary = None
    if auto_sync and access_token and plan.get("scheduledBlocks"):
        try:
            sync_result = sync_blocks_to_google_calendar(
                access_token=access_token,
                blocks=plan["scheduledBlocks"],
                timezone_name=tz_name,
            )
            plan["scheduledBlocks"] = sync_result["syncedBlocks"] or plan["scheduledBlocks"]
            synced_summary = {
                "syncedCount": len(sync_result["syncedBlocks"]),
                "errors": sync_result["errors"],
            }
        except PermissionError as exc:
            calendar_warning = str(exc)

    if calendar_warning:
        plan.setdefault("warnings", []).append(calendar_warning)

    plan["existingEvents"] = existing_events
    plan["calendarChecked"] = calendar_checked
    plan["calendarSync"] = synced_summary
    return jsonify(plan)


@app.post("/api/calendar/sync-schedule")
@require_firebase_user
def google_calendar_sync_schedule():
    access_token = _resolve_request_calendar_token()
    if not access_token:
        return jsonify({
            "error": "Connect Google Calendar before syncing your timetable.",
            "needsAuth": True,
        }), 401

    data = request.get_json(silent=True) or {}
    blocks = data.get("blocks") if isinstance(data.get("blocks"), list) else []
    tz_name = str(data.get("timezone") or "UTC")
    utc_offset = int(data.get("utcOffsetMinutes") if data.get("utcOffsetMinutes") is not None else 330)
    if not blocks:
        return jsonify({"error": "No scheduled timetable blocks provided to sync."}), 400

    # Re-verify live Google Calendar conflicts right before writing events
    tz = build_tz(utc_offset)
    starts = [parse_iso_to_tz(b.get("startIso"), tz) for b in blocks]
    ends = [parse_iso_to_tz(b.get("endIso"), tz) for b in blocks]
    valid_starts = [s for s in starts if s is not None]
    valid_ends = [e for e in ends if e is not None]
    if not valid_starts or not valid_ends:
        return jsonify({"error": "Invalid block timestamps."}), 400

    try:
        live_events, _ = fetch_google_calendar_events(
            access_token=access_token,
            time_min_iso=(min(valid_starts) - timedelta(hours=1)).isoformat(),
            time_max_iso=(max(valid_ends) + timedelta(hours=1)).isoformat(),
            timezone_name=tz_name,
        )
        updating_ids = {str(b.get("googleEventId")) for b in blocks if b.get("googleEventId")}
        conflicts = []
        for blk in blocks:
            bs = parse_iso_to_tz(blk.get("startIso"), tz)
            be = parse_iso_to_tz(blk.get("endIso"), tz)
            if not bs or not be:
                continue
            for ev in live_events:
                if ev.get("allDay") or ev.get("transparency") == "transparent":
                    continue
                if str(ev.get("id") or "") in updating_ids:
                    continue
                es = parse_iso_to_tz(ev.get("start"), tz)
                ee = parse_iso_to_tz(ev.get("end"), tz)
                if es and ee and bs < ee and be > es:
                    conflicts.append(f'"{blk.get("title")}" overlaps existing event "{ev.get("summary")}"')

        if conflicts:
            return jsonify({
                "error": "New calendar conflict detected before sync: " + "; ".join(conflicts[:3]) + ". Click Re-Optimize to route around it.",
                "conflicts": conflicts,
            }), 409

        result = sync_blocks_to_google_calendar(
            access_token=access_token,
            blocks=blocks,
            timezone_name=tz_name,
        )
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True}), 401
    except requests.RequestException:
        logger.exception("Failed syncing blocks to Google Calendar.")
        return jsonify({"error": "Google Calendar sync failed. Please try again."}), 502

    return jsonify({
        "syncedBlocks": result["syncedBlocks"],
        "errors": result["errors"],
        "syncedCount": len(result["syncedBlocks"]),
    })


@app.patch("/api/calendar/tasks/<event_id>/status")
@require_firebase_user
def google_calendar_toggle_task(event_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,256}", event_id):
        return jsonify({"error": "Invalid calendar event ID."}), 400
    access_token = _resolve_request_calendar_token()
    if not access_token:
        return jsonify({"error": "Google Calendar is not connected.", "needsAuth": True}), 401

    data = request.get_json(silent=True) or {}
    completed = bool(data.get("completed", True))
    try:
        updated = update_google_calendar_task_completion(
            access_token=access_token,
            event_id=event_id,
            completed=completed,
        )
        return jsonify(updated)
    except requests.RequestException:
        logger.exception("Failed updating task completion on Google Calendar.")
        return jsonify({"error": "Could not update Google Calendar event status."}), 502


@app.delete("/api/calendar/events/<event_id>")
@require_firebase_user
def google_calendar_remove_event(event_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]{4,256}", event_id):
        return jsonify({"error": "Invalid calendar event ID."}), 400
    access_token = _resolve_request_calendar_token()
    if not access_token:
        return jsonify({"error": "Google Calendar is not connected.", "needsAuth": True}), 401
    try:
        delete_google_calendar_event(access_token=access_token, event_id=event_id)
        return jsonify({"deleted": True, "id": event_id})
    except requests.RequestException:
        logger.exception("Failed deleting Google Calendar event.")
        return jsonify({"error": "Could not delete Google Calendar event."}), 502


@app.post("/api/smart-scheduler/reschedule-unfinished")
@require_firebase_user
def smart_scheduler_reschedule_unfinished():
    api_key = _resolve_request_gemini_key()
    if not api_key:
        return jsonify({
            "error": "Gemini API key is required to reschedule unfinished tasks.",
            "needsGeminiKey": True,
        }), 503

    data = request.get_json(silent=True) or {}
    client_blocks = data.get("blocks") if isinstance(data.get("blocks"), list) else []
    client_tasks = data.get("tasks") if isinstance(data.get("tasks"), list) else []
    preferences = data.get("preferences") if isinstance(data.get("preferences"), dict) else {}
    utc_offset = int(data.get("utcOffsetMinutes") if data.get("utcOffsetMinutes") is not None else 330)
    tz_name = str(data.get("timezone") or "Asia/Kolkata")
    model = str(data.get("model") or "").strip() or None
    include_all_pending = bool(data.get("includeAllPending", False))
    auto_sync = bool(data.get("autoSyncCalendar", True))

    tz = build_tz(utc_offset)
    now_dt = datetime.now(tz)

    access_token = _resolve_request_calendar_token()
    past_start = now_dt - timedelta(days=7)
    future_end = now_dt + timedelta(days=8)
    live_events = []
    if access_token:
        try:
            live_events, _ = fetch_google_calendar_events(
                access_token=access_token,
                time_min_iso=past_start.isoformat(),
                time_max_iso=future_end.isoformat(),
                timezone_name=tz_name,
            )
        except Exception:
            logger.warning("Could not fetch live Google Calendar events during auto-reschedule.")

    # Collect unfinished overdue/carry-over items from both local schedule and Google Calendar
    unfinished_by_key: dict[str, dict] = {}

    for blk in client_blocks:
        if blk.get("completed"):
            continue
        end_dt = parse_iso_to_tz(blk.get("endIso"), tz)
        is_past_due = bool(end_dt and end_dt <= now_dt)
        if not is_past_due and not include_all_pending and not blk.get("forceReschedule"):
            continue
        key = str(blk.get("googleEventId") or blk.get("blockId") or blk.get("taskId") or secrets.token_hex(4))
        unfinished_by_key[key] = {
            "id": str(blk.get("taskId") or f"task-{secrets.token_hex(4)}"),
            "title": str(blk.get("title") or "Unfinished Task"),
            "priority": blk.get("priority") if blk.get("priority") in ("critical", "high", "medium", "low") else "high",
            "estimatedMinutes": max(15, int(blk.get("durationMinutes") or 45)),
            "deadlineIso": blk.get("deadlineIso"),
            "category": blk.get("category") or "DEEP_WORK",
            "preferredWindow": "any",
            "splittable": True,
            "notes": "Carried over unfinished session — prioritize completion.",
            "completed": False,
            "googleEventId": blk.get("googleEventId"),
            "rescheduleCount": int(blk.get("rescheduleCount") or 0) + 1,
        }

    # Also detect past-due uncompleted Ayron tasks directly from Google Calendar!
    for ev in live_events:
        if not ev.get("isAyronTask") or ev.get("ayronCompleted"):
            continue
        ev_end = parse_iso_to_tz(ev.get("end"), tz)
        ev_start = parse_iso_to_tz(ev.get("start"), tz)
        if not ev_end or not ev_start:
            continue
        is_past_due = ev_end <= now_dt
        if not is_past_due and not include_all_pending:
            continue
        ev_id = str(ev.get("id") or "")
        if ev_id and ev_id not in unfinished_by_key:
            dur_mins = max(15, int((ev_end - ev_start).total_seconds() // 60))
            clean_title = str(ev.get("summary") or "Task").lstrip("✅⚡ ").strip()
            unfinished_by_key[ev_id] = {
                "id": str(ev.get("ayronTaskId") or f"task-{secrets.token_hex(4)}"),
                "title": clean_title,
                "priority": ev.get("ayronPriority") if ev.get("ayronPriority") in ("critical", "high", "medium", "low") else "high",
                "estimatedMinutes": dur_mins,
                "deadlineIso": ev.get("ayronDeadline") or None,
                "category": "DEEP_WORK",
                "preferredWindow": "any",
                "splittable": True,
                "notes": "Detected unfinished on Google Calendar and auto-rescheduled.",
                "completed": False,
                "googleEventId": ev_id,
                "rescheduleCount": int(ev.get("ayronRescheduleCount") or 0) + 1,
            }

    if include_all_pending:
        scheduled_task_ids = {item["id"] for item in unfinished_by_key.values()}
        for t in client_tasks:
            if t.get("completed"):
                continue
            tid = str(t.get("id") or f"task-{secrets.token_hex(4)}")
            if tid not in scheduled_task_ids:
                unfinished_by_key[tid] = {
                    **t,
                    "id": tid,
                    "rescheduleCount": int(t.get("rescheduleCount") or 0) + 1,
                }

    unfinished_list = list(unfinished_by_key.values())
    if not unfinished_list:
        return jsonify({
            "rescheduledCount": 0,
            "message": "All past scheduled tasks are already completed — nothing overdue to reschedule!",
            "scheduledBlocks": [],
        })

    # Ensure reschedule looks across at least 3-7 days if today's remaining window is tight
    resched_prefs = {
        **preferences,
        "startDate": now_dt.date().isoformat(),
        "horizon": preferences.get("horizon") or "weekly",
        "horizonDays": max(3, int(preferences.get("horizonDays") or 7)),
    }
    upcoming_events = [
        ev for ev in live_events
        if (parse_iso_to_tz(ev.get("end"), tz) or now_dt) > now_dt
    ]

    try:
        plan = generate_optimized_timetable(
            api_key=api_key,
            prompt_text=(
                "Automatically reschedule these unfinished/missed tasks into optimal conflict-free "
                "slots starting from right now. Prioritize overdue and high-priority tasks first."
            ),
            tasks_input=unfinished_list,
            existing_events=upcoming_events,
            preferences=resched_prefs,
            utc_offset_minutes=utc_offset,
            timezone_name=tz_name,
            preferred_model=model,
            is_reschedule=True,
        )
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502
    except Exception:
        logger.exception("Unfinished task rescheduling failed.")
        return jsonify({"error": "Could not reschedule unfinished tasks right now."}), 500

    synced_summary = None
    if auto_sync and access_token and plan.get("scheduledBlocks"):
        try:
            sync_res = sync_blocks_to_google_calendar(
                access_token=access_token,
                blocks=plan["scheduledBlocks"],
                timezone_name=tz_name,
            )
            plan["scheduledBlocks"] = sync_res["syncedBlocks"] or plan["scheduledBlocks"]
            synced_summary = {
                "syncedCount": len(sync_res["syncedBlocks"]),
                "errors": sync_res["errors"],
            }
        except PermissionError as exc:
            plan.setdefault("warnings", []).append(str(exc))

    plan["rescheduledCount"] = len(unfinished_list)
    plan["existingEvents"] = upcoming_events
    plan["calendarSync"] = synced_summary
    return jsonify(plan)


@app.post("/api/home-agent")
@require_firebase_user
def home_build_calendar_agent():
    """
    Unified conversational + multimodal image Calendar & Timetable endpoint for Home & Build.
    Understands text prompts (with specific times, dates, and custom reminders like 'before 5 min')
    AND uploaded images (such as college class timetables, exam sheets, or routine screenshots),
    checks live Google Calendar conflicts, and adds single or recurring events directly.
    """
    api_key = _resolve_request_gemini_key()
    if not api_key:
        return jsonify({
            "error": "Gemini API key is required. Configure GEMINI_API_KEY in .env or Smart Scheduler settings.",
            "needsGeminiKey": True,
        }), 503

    data = request.get_json(silent=True) or {}
    message = str(data.get("message") or "").strip()[:5000]
    raw_images = data.get("images") if isinstance(data.get("images"), list) else []
    utc_offset = int(data.get("utcOffsetMinutes") if data.get("utcOffsetMinutes") is not None else 330)
    tz_name = str(data.get("timezone") or "Asia/Kolkata")
    model = str(data.get("model") or "").strip() or None
    auto_add = bool(data.get("autoAddToCalendar", True))

    clean_images = []
    for img in raw_images[:4]:
        if isinstance(img, dict) and isinstance(img.get("data"), str) and img["data"].strip():
            clean_images.append({
                "data": img["data"].strip(),
                "mimeType": str(img.get("mimeType") or "image/jpeg"),
            })

    if not message and not clean_images:
        return jsonify({"error": "Type a prompt or attach a timetable/schedule image."}), 400

    tz = build_tz(utc_offset)
    now_dt = datetime.now(tz)
    access_token = _resolve_request_calendar_token()
    existing_events = []
    calendar_connected = bool(access_token)

    if access_token:
        try:
            existing_events, _ = fetch_google_calendar_events(
                access_token=access_token,
                time_min_iso=(now_dt - timedelta(hours=2)).isoformat(),
                time_max_iso=(now_dt + timedelta(days=14)).isoformat(),
                timezone_name=tz_name,
            )
        except PermissionError:
            calendar_connected = False
            access_token = None
        except requests.RequestException:
            logger.warning("Could not prefetch Google Calendar events in home_build_calendar_agent.")

    try:
        agent_out = run_home_build_agent(
            api_key=api_key,
            prompt_text=message,
            images=clean_images,
            existing_events=existing_events,
            utc_offset_minutes=utc_offset,
            timezone_name=tz_name,
            preferred_model=model,
        )
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 502
    except Exception:
        logger.exception("Home & Build multimodal calendar agent failed.")
        return jsonify({"error": "Could not analyze that schedule/image right now. Please try again."}), 500

    intent = agent_out["intent"]
    prepared_events = agent_out["preparedEvents"]
    synced_events = []
    sync_errors = []
    needs_calendar_auth = False

    if intent == "schedule_calendar" and prepared_events:
        if access_token and auto_add:
            try:
                sync_res = sync_rich_events_to_google_calendar(
                    access_token=access_token,
                    events_to_create=prepared_events,
                    timezone_name=tz_name,
                )
                synced_events = sync_res["syncedEvents"]
                sync_errors = sync_res["errors"]
            except PermissionError:
                needs_calendar_auth = True
                calendar_connected = False
        elif not access_token:
            needs_calendar_auth = True
    elif intent in ("query_calendar", "reschedule_unfinished") and not access_token:
        needs_calendar_auth = True

    return jsonify({
        "intent": intent,
        "reply": agent_out["reply"],
        "events": synced_events if synced_events else prepared_events,
        "syncedCount": len(synced_events),
        "calendarConnected": calendar_connected,
        "needsCalendarAuth": needs_calendar_auth,
        "upcomingCalendarEvents": existing_events[:15] if intent == "query_calendar" else [],
        "warnings": (agent_out.get("warnings") or []) + sync_errors,
        "modelUsed": agent_out["modelUsed"],
    })


@app.post("/api/calendar/add-prepared-events")
@require_firebase_user
def google_calendar_add_prepared_events():
    access_token = _resolve_request_calendar_token()
    if not access_token:
        return jsonify({
            "error": "Connect Google Calendar first to add these events.",
            "needsAuth": True,
        }), 401

    data = request.get_json(silent=True) or {}
    events = data.get("events") if isinstance(data.get("events"), list) else []
    tz_name = str(data.get("timezone") or "Asia/Kolkata")
    if not events:
        return jsonify({"error": "No events provided to add."}), 400

    try:
        res = sync_rich_events_to_google_calendar(
            access_token=access_token,
            events_to_create=events,
            timezone_name=tz_name,
        )
        return jsonify({
            "syncedEvents": res["syncedEvents"],
            "syncedCount": len(res["syncedEvents"]),
            "errors": res["errors"],
        })
    except PermissionError as exc:
        return jsonify({"error": str(exc), "needsAuth": True}), 401
    except requests.RequestException:
        logger.exception("Failed adding prepared events to Google Calendar.")
        return jsonify({"error": "Could not add events to Google Calendar right now."}), 502


if __name__ == "__main__":
    app.run(debug=False)