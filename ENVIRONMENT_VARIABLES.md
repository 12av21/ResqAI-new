# Environment Variables

ResQAI keeps all sensitive credentials strictly on the server side. Never expose private API keys in `VITE_*` client environment variables or commit `.env` files to version control.

## Server-Side Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `3000` | HTTP port bound by the Express server (`0.0.0.0`). |
| `NODE_ENV` | Production | `development` | Set to `production` in `npm run start` to serve static `dist/` instead of Vite middleware. |
| `GEMINI_API_KEY` | Recommended | *(unset)* | Google Gemini API key used server-side by `@google/genai` for `/api/ai/*` endpoints. When unset, the server returns `503 GEMINI_NOT_CONFIGURED` and the client automatically runs deterministic rule-based triage (`FALLBACK_RULES`). |

## Firebase Client Configuration

Public Firebase client identifiers (API key, `projectId`, `authDomain`, `firestoreDatabaseId`) are stored in `firebase-applet-config.json` and loaded by `src/lib/firebase.ts` and `server.ts`. Access control is enforced server-side via Firebase Auth and `firestore.rules`.

## Local `.env` Example

See `.env.example` in the repository root:

```dotenv
GEMINI_API_KEY=your_gemini_api_key_here
PORT=3000
```
