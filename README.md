# TrustLens

TrustLens is a mobile fraud-prevention application developed as a final-year project. It helps users assess suspicious phone numbers, SMS sender IDs, social-media accounts, and links; submit evidence-backed community reports; and enable device-level threat protection on Android.

## Features

- Phone-number sign-in and registration using one-time passwords (OTPs)
- Community searches for suspicious callers, SMS senders, and social accounts
- Fraud reports with a reason, location context, and optional screenshot evidence
- Aggregated community risk profiles and report trends
- Link scanning with URL reputation, page inspection, deterministic indicators, and optional Gemma review
- In-app link preview before opening a scanned destination
- Optional Android call screening, SMS sender checks, and threat notifications
- Local report and reputation caches for startup and offline fallback

## Architecture

The app consists of an Expo and React Native mobile client, a FastAPI service for link analysis and OTP operations, Supabase for community data, and a custom Android module for device-level security. The older Express OTP service remains as a fallback.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the application and component diagrams.

## Repository Layout

```text
.
├── ai/          FastAPI link scanner and OTP backend
├── backend/     Legacy Node.js and Express OTP service
├── docs/        API flow and database documentation
├── frontend/    Expo and React Native application
└── supabase/    Database migrations
```

## Requirements

- Node.js and npm
- Python 3.10 or newer
- A Supabase project
- Android Studio and an Android device or emulator for native Android features
- Optional provider credentials for OTP, page extraction, URL reputation, AI review, and place search

Gemma and some Python dependencies require substantial memory. Set `GEMMA_ENABLED=false` to run link analysis without the local model.

## Configure Supabase

Apply the SQL migrations in [`supabase/migrations/`](./supabase/migrations/) to your Supabase project in filename order. Configure the `TrustLens` Storage bucket for evidence uploads and review the database and bucket Row Level Security policies before deployment.

## Run the Mobile App

```bash
cd frontend
npm install
cp .env.example .env
npm start
```

For Android, use `npm run android` after installing the required Android tooling.

Configure the client values in `frontend/.env`:

```dotenv
EXPO_PUBLIC_SUPABASE_URL=your_supabase_project_url
EXPO_PUBLIC_SUPABASE_KEY=your_supabase_publishable_key
EXPO_PUBLIC_GOOGLE_PLACES_API_KEY=your_restricted_places_key
```

Copy the values from [`frontend/.env.example`](./frontend/.env.example). `EXPO_PUBLIC_*` variables are embedded in the client bundle: use only public/publishable keys, never service-role credentials. Restrict client keys in their provider consoles. Local `.env` files are ignored by Git.

The app prompts for the FastAPI base URL on the sign-in or registration screen and stores it on the device. Use a URL reachable from the device, such as your development machine's LAN address or an HTTPS tunnel.

## Run the FastAPI Service

```bash
cd ai
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Set server-side credentials in `ai/.env`; never commit the file or put these values in `EXPO_PUBLIC_*` variables. The integrations are optional, but OTP requires an Arkesel key, and missing scanning credentials reduce available scan signals. Gemma can be disabled independently.

```dotenv
ARKESEL_API_KEY=your_sms_provider_key
FIRECRAWL_API_KEY=your_firecrawl_key
GOOGLE_WEB_RISK_API_KEY=your_google_web_risk_key
GEMMA_ENABLED=true
HF_TOKEN=optional_hugging_face_token
```

Available endpoints:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Service and integration status |
| `POST` | `/links/analyze` | Analyze a submitted URL |
| `POST` | `/auth/send-otp` | Send a phone verification code |
| `POST` | `/auth/verify-otp` | Verify a phone verification code |

Link scanning validates the URL, checks Google Web Risk, extracts page or document content, applies deterministic scam and phishing indicators, and optionally asks Gemma to review ambiguous or content-rich pages. Results are advisory; a clean scan does not prove a link is safe.

## Legacy Express OTP Service

The original service in [`backend/`](./backend/) can be run when needed:

```bash
cd backend
npm install
ARKESEL_API_KEY=your_sms_provider_key npm start
```

It listens on port `3000` by default and exposes `GET /health`, `POST /auth/send-otp`, and `POST /auth/verify-otp`. The Node service reads `ARKESEL_API_KEY` from the process environment; it does not load `.env` files automatically. FastAPI is the primary backend.

## Android Security Module

The custom Expo module is in [`frontend/modules/trustlens-security/`](./frontend/modules/trustlens-security/). Android call screening and SMS protection require the relevant OS permissions and roles. The module is not available in standard Expo Go; use a custom development or production build.

The native reputation cache stores subject identifiers and risk metadata, not SMS message bodies or precise device locations.

## Security and Privacy

- Never commit `.env` files, API credentials, private keys, or Supabase service-role keys.
- Rotate credentials that may have been exposed, including credentials present in earlier commits.
- Treat all `EXPO_PUBLIC_*` values as public after bundling.
- Review Supabase RLS and Storage policies before using real user data.
- Treat link analysis and AI output as risk indicators, not guarantees.
- Collect only the location and report data needed for the app's features.

This project is not a security certification. Review key restrictions, quotas, policies, permissions, and operational controls before deploying it for real users.
