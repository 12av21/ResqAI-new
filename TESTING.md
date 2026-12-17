# ResQAI Testing & Verification Guide

## 1. Automated Test Suites (Vitest + Supertest + React Testing Library)

Run the full TypeScript check, ESLint + Firestore security rules check, and automated test suite:

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

### Coverage Overview

| Suite File | Environment | Verified Behaviors |
|---|---|---|
| `tests/server.api.test.ts` | Node (`supertest`) | `/api/health` & security headers, `/api/contact` validation/creation, `401` enforcement across all `/api/ai/*` endpoints, malformed JWT rejection, coordinate & base64 size validation (`400`), `503 GEMINI_NOT_CONFIGURED` safe fallback, and per-UID rate limiting (`429`). |
| `tests/resqCore.test.ts` | Node | Haversine distance/ETA, rescue team ranking (excluding `OFF_DUTY`, prioritizing `AVAILABLE` & disaster capability), facility ranking, 2 km incident clustering, hazard-aware evacuation corridor ordering, deterministic offline triage scoring & 1.5 km duplicate detection, missing-person text fallback, risk disclaimer enforcement, and structural `firestore.rules` RBAC verification. |
| `tests/frontend.ui.test.tsx` | jsdom (`@testing-library/react`) | `ProtectedRoute` unauthenticated redirect (`/login`), suspended account block (`active: false`), Citizen RBAC boundary redirect away from `/admin`, Admin access allow, `IncidentCard` & `StatusChips` rendering. |

## 2. Firestore Security Rules Emulator Suite (`firestore.test.js`)

The repository also includes a full live Emulator integration suite in `firestore.test.js` testing all 12 Firestore collections across Citizen, Responder, Authority, and Admin tokens using `@firebase/rules-unit-testing`.

### Prerequisite: Java (JDK 11+)
The Firebase Firestore Emulator requires a Java Runtime Environment (`java`). In container environments without a JDK installed, `firebase emulators:exec` cannot launch and is marked **Skipped / Blocked on missing JDK**.

To execute `firestore.test.js` locally where Java is available:

```bash
firebase emulators:exec --only firestore --project demo-no-project "node --test firestore.test.js"
```
