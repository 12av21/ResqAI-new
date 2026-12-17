# Environment Variables

ResQAI keeps all sensitive credentials strictly on the server side (`server.ts`). Never place private keys, service-account JSONs, or `GEMINI_API_KEY` into `VITE_*` client environment variables, and never commit `.env` or service-account JSON files to Git.

## 1. Public Firebase Web Configuration

Loaded by `src/lib/firebase.ts` at build time. Defaults are provided by `firebase-applet-config.json`, and any `VITE_FIREBASE_*` variable overrides its corresponding field for Render builds:

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_FIREBASE_API_KEY` | Optional override | `firebase-applet-config.json` | Public Firebase Web API key. |
| `VITE_FIREBASE_AUTH_DOMAIN` | Optional override | `firebase-applet-config.json` | Firebase Auth domain (`gen-lang-client-0158654713.firebaseapp.com`). |
| `VITE_FIREBASE_PROJECT_ID` | Optional override | `gen-lang-client-0158654713` | Public Firebase Project ID. |
| `VITE_FIREBASE_STORAGE_BUCKET` | Optional override | `firebase-applet-config.json` | Firebase Storage bucket. |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional override | `firebase-applet-config.json` | Firebase sender ID. |
| `VITE_FIREBASE_APP_ID` | Optional override | `firebase-applet-config.json` | Firebase Web App ID. |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | Optional override | `ai-studio-resqainew-d2ba1536-69e1-4110-bd04-6e3190a02c1f` | Target Firestore named database ID. |

## 2. Server-Only Firebase Admin Credentials (Render Secrets)

Used strictly on the Express backend (`server.ts`) for `POST /api/admin/users`. Admin SDK provisioning stays **disabled** (`HTTP 503 FIREBASE_ADMIN_NOT_CONFIGURED`) until valid credentials whose `project_id` matches `FIREBASE_PROJECT_ID` are supplied via **one** of the following Render Secret options:

| Variable | Required | Default | Description |
|---|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Option A (Recommended) | *(unset)* | Full Firebase service-account JSON string (or base64-encoded JSON) for project `gen-lang-client-0158654713`. Store as a Render Secret Env Var. |
| `FIREBASE_CLIENT_EMAIL` | Option B | *(unset)* | Service account `client_email` (used with `FIREBASE_PRIVATE_KEY`). |
| `FIREBASE_PRIVATE_KEY` | Option B | *(unset)* | Service account `private_key` PEM string (`\n` escapes are normalized automatically). |
| `GOOGLE_APPLICATION_CREDENTIALS` | Option C | *(unset)* | Path to a Render Secret File containing the service-account JSON (e.g. `/etc/secrets/firebase-service-account.json`). |

## 3. Gemini API Key (Server-Only)

| Variable | Required | Default | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | Recommended | *(unset)* | Server-only Google Gemini API key used by `/api/ai/*`. When unset, endpoints return `503 GEMINI_NOT_CONFIGURED` and the client automatically applies deterministic rule-based triage (`FALLBACK_RULES`). |

## 4. Runtime Configuration

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | Managed by Render | `3000` | HTTP port bound by Express on `0.0.0.0`. |
| `NODE_ENV` | Production (`render.yaml` / `npm start`) | `development` | Enables static serving from `dist/` and SPA fallback in `server.ts`. |
| `FIREBASE_PROJECT_ID` | Recommended | `firebase-applet-config.json` | Expected Firebase project ID enforced against Admin credentials (`gen-lang-client-0158654713`). |
| `FIREBASE_DATABASE_ID` | Recommended | `firebase-applet-config.json` | Target Firestore named database ID (`ai-studio-resqainew-d2ba1536-69e1-4110-bd04-6e3190a02c1f`). |
| `ALLOWED_ORIGINS` | Optional | Same-origin + `RENDER_EXTERNAL_URL` | Comma-separated list of additional allowed browser CORS origins for `/api/*`. Cross-origin requests from unlisted origins are rejected with `403`. |
