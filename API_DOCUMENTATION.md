# ResQAI Backend API Documentation

All endpoints are served by `/server.ts` on port `3000` (same origin as the Vite/production frontend).

## Authentication

All `/api/ai/*` endpoints require a valid Firebase ID token in the `Authorization` header:

```
Authorization: Bearer <firebase-id-token>
```

`verifyFirebaseIdToken` validates:
- JWT header algorithm (`RS256`) and key ID (`kid`)
- Expiration (`exp`), Audience (`aud == projectId`), Issuer (`iss == https://securetoken.google.com/<projectId>`), and Subject (`sub`)
- RSA-SHA256 signature against Google's official public X.509 certificates (`securetoken@system.gserviceaccount.com`)

## Endpoints

### `GET /api/health`
- **Auth**: Public
- **Response (`200 OK`)**:
  ```json
  {
    "status": "ok",
    "geminiConfigured": false,
    "projectId": "gen-lang-client-0158654713",
    "timestamp": "2026-12-16T00:00:00.000Z"
  }
  ```

### `POST /api/contact`
- **Auth**: Public (Rate-limited: 15 req/min per IP)
- **Body**: `{ "name": string, "email": string, "organization"?: string, "topic"?: string, "message": string }`
- **Validation**: `name >= 2 chars`, `email` contains `@`, `message >= 10 chars`.
- **Response (`201 Created`)**: `{ "ok": true, "referenceId": "inq_...", "status": "received", "message": "..." }`

### `POST /api/ai/analyze-incident`
- **Auth**: Required (`401` if missing/invalid)
- **Rate Limit**: 30 req/min per authenticated UID
- **Validation**:
  - `title` string (2–200 chars), `description` string (5–4000 chars)
  - Optional `latitude` `[-90, 90]`, `longitude` `[-180, 180]`
  - Optional `evidenceBase64` max 450,000 chars
- **Response (`200 OK`)**: Structured triage JSON (`category`, `priorityScore`, `summary`, `priorityRationale`, `missingInfoWarnings`, `urgencyIndicators`, `confidence`, `recommendationReason`, `duplicateIndex`, `duplicateNote`).
- **Fallback Behavior**: Returns `503` (`code: "GEMINI_NOT_CONFIGURED"`) if `GEMINI_API_KEY` is unset; the client (`resqAiClient.ts`) automatically switches to deterministic `FALLBACK_RULES`.

### `POST /api/ai/risk-prediction`
- **Auth**: Required
- **Rate Limit**: 15 req/min per UID
- **Validation**: `historicalSummary` string (`>= 5` chars, truncated at 6000 chars)
- **Response (`200 OK`)**: `{ "disclaimer": "...", "zones": [{ "locality", "hazardType", "riskLevel", "rationale", "earlyWarningAction" }] }`

### `POST /api/ai/assistant`
- **Auth**: Required
- **Rate Limit**: 25 req/min per UID
- **Validation**: `question` string (3–1000 chars)
- **Response (`200 OK`)**: `{ "answer": "..." }`

### `POST /api/ai/compare-missing-person`
- **Auth**: Required
- **Rate Limit**: 25 req/min per UID
- **Validation**: At least one of `referenceBase64`, `candidateBase64`, or `candidateNotes`; images capped at 450,000 chars each.
- **Response (`200 OK`)**: `{ "similarityScore": number, "visualComparisonNotes": "..." }`

### `POST /api/ai/guidance`
- **Auth**: Required
- **Rate Limit**: 25 req/min per UID
- **Response**: `text/event-stream` Server-Sent Events emitting `data: {"delta":"..."}` chunks and `data: {"done":true}`.

## Common Error Responses

- `400 Bad Request`: Missing or out-of-range fields / oversized base64 image.
- `401 Unauthorized`: Missing, malformed, expired, or invalid Firebase ID token.
- `429 Too Many Requests`: Per-UID/endpoint sliding rate limit exceeded.
- `502 Bad Gateway`: Upstream AI model returned an unrecoverable error or empty output.
- `503 Service Unavailable`: `GEMINI_API_KEY` is not configured (`GEMINI_NOT_CONFIGURED`).
