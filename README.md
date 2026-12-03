# Ayron AI Assistant

Ayron is a Flask-powered AI assistant with Google and email-code sign-in, chat history, and assistant modules.

## Features

- **AI-Powered Smart Timetable Scheduler (Gemini API + Google OAuth + Google Calendar API)**:
  - Understands natural-language scheduling prompts, priorities, deadlines, focus preferences, and daily/weekly availability using free-tier Gemini models (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`) via the official `google-genai` SDK
  - Integrates Google OAuth 2.0 (zero-config Firebase Google Sign-In Calendar popup + optional server-side OAuth 2.0 PKCE refresh tokens) and Google Calendar API v3
  - Checks existing Google Calendar events, guarantees conflict-free daily/weekly timetables, batch-schedules tasks to Google Calendar, tracks completion, and automatically reschedules unfinished/overdue tasks
- Google sign-in and one-time email verification codes
- Firebase Authentication and Firestore user profiles
- AI assistant and utility APIs powered by Groq
- Tavily web search and OpenAI-assisted sourced research
- Cloudflare Workers AI image generation and an interactive sketch canvas
- Weather, cricket, holiday/special-date, and PDF tools

## Requirements

- Python 3.11 or newer
- A Firebase project with Authentication (Google provider) and Firestore enabled
- Firebase Admin SDK credentials with Authentication and Firestore access
- SMTP credentials for email-code sign-in
- API keys for any assistant modules you want to use

## Run locally

1. Copy `.env.example` to `.env` and set the required values. Never commit `.env`, Firebase service-account JSON files, SMTP credentials, or API keys.
2. Install Python dependencies and start Flask:

   ```powershell
   python -m venv venv
   .\venv\Scripts\python.exe -m pip install -r requirements.txt
   .\venv\Scripts\python.exe app.py
   ```

3. Open `http://127.0.0.1:5000`.

### Smart Scheduler Free-Tier Setup (Gemini API + Google Calendar)

1. **Gemini API (Free Tier)**: Create a free API key at https://aistudio.google.com/api-keys and add `GEMINI_API_KEY=...` to `.env` (or paste it directly inside **Smart Scheduler → Gemini API Setup** in the UI). Defaults to `gemini-4-hydrogen` with automatic free-tier fallback to `gemini-3.8-flash` and `gemini-3.5-flash-lite`.
2. **Google Calendar API & OAuth (Free Tier)**:
   - In Google Cloud Console (for your Firebase project `ayron-7535f`), enable the **Google Calendar API** (APIs & Services → Library → Google Calendar API).
   - **Zero-config OAuth**: Click **Connect Google Calendar** in Smart Scheduler to authorize via Firebase Google Sign-In popup (`calendar.events` & `calendar.readonly` scopes).
   - **Optional offline refresh tokens**: Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=http://127.0.0.1:5000/api/calendar/oauth/callback` to `.env` for persistent server-side OAuth 2.0 PKCE sessions.

For local Firebase Admin access, either set `GOOGLE_APPLICATION_CREDENTIALS` to a service-account JSON file outside the repository or provide `FIREBASE_SERVICE_ACCOUNT_JSON` through a secure environment variable.

## Deploy to Vercel

This is a Flask application. Vercel detects the `app` instance in the root `app.py` and serves all application routes through its Python function; do not add a catch-all rewrite or a separate `api/index.py` wrapper. Import the GitHub repository into Vercel, use the Flask framework preset, and deploy from the repository root. Set the required environment variables in the Vercel project settings; do not upload local `.env` or service-account files. The site and authentication-config route can load without `GROQ_API_KEY`; AI endpoints return a clear `503` until it is configured.

The Firebase service account must be provided through a protected environment variable or an appropriate workload identity. A path such as `C:\Users\...\Downloads\...json` only exists on the local computer and will not work in a cloud deployment.

Set these variables for both Preview and Production deployments:

- `FIREBASE_PROJECT_ID`
- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_MESSAGING_SENDER_ID`
- `FIREBASE_APP_ID`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (or a supported workload identity)
- `EMAIL_OTP_SECRET`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, and `SMTP_PASSWORD`
- `GROQ_API_KEY`

Set optional module keys such as `OPENWEATHER_API_KEY` and `CRICKET_API_KEY` if those modules are needed. The composer tools require server-side `TAVILY_API_KEY` for web search, `TAVILY_API_KEY` plus `OPENAI_API_KEY` for deep research, and `CLOUDFLARE_ACCOUNT_ID` plus `CLOUDFLARE_API_TOKEN` for image generation. `OPENAI_MODEL` and `CLOUDFLARE_IMAGE_MODEL` can optionally override their defaults. Set these in the hosting provider's environment settings as well as local `.env`; never place API keys in frontend code or commit them.
To show the next holiday above the chat welcome screen, set `CALENDARIFIC_API_KEY` and optionally `CALENDARIFIC_COUNTRY` (two-letter country code, default `IN`) in the server environment. Do not put the Calendarific key in frontend code or commit it.

Firebase must authorize the deployed site's domain for Google sign-in. Deploy `firestore.rules` to the same Firebase project.

## Authentication setup

See [AUTH_SETUP.md](AUTH_SETUP.md) for Firebase, SMTP, email-code, and security setup details.

## License

No license is currently specified. All rights reserved unless the repository owner adds a license.
