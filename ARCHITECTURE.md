# ResQAI System Architecture

## 1. High-Level Overview

ResQAI operates as a unified full-stack Node.js + React Progressive Web Application backed by Cloud Firestore and Firebase Authentication:

```
Browser (React 19 + Vite PWA + IndexedDB)
  ├── Direct Firebase Auth (Google Sign-In -> RS256 ID Token)
  ├── Real-time Cloud Firestore Streams (RBAC enforced by firestore.rules)
  └── HTTPS Proxy Requests -> Express Server (server.ts, Port 3000)
                               ├── Firebase RS256 ID Token Verification
                               ├── Input Validation & Per-User Rate Limiting
                               └── @google/genai Interactions API (GEMINI_API_KEY)
```

## 2. Directory Structure

- `server.ts`: Express server exporting `createApp()` and serving `/api/*`, Vite middleware in development (`hmr: false`), or static `dist/` in production.
- `src/App.tsx`: React Router routes and `ProtectedRoute` guard (session verification, active account check, role enforcement).
- `src/context/ResQContext.tsx`: Central state provider coordinating Firebase Auth listeners, deduplicated user provisioning, Firestore listeners, IndexedDB offline sync, GPS state, and transactional actions.
- `src/lib/resqRepository.ts`: Firestore CRUD, atomic `runTransaction` workflows (`verifyAndDispatchIncident`, `updateResponderMissionStatus`, `updateOwnSubmittedIncident`), and immutable `audit_logs` writers.
- `src/lib/resqAiClient.ts`: Client wrapper for `/api/ai/*` with automatic deterministic rule fallback (`FALLBACK_RULES` / `SPATIAL_FALLBACK` / `OFFLINE_PROTOCOL`) whenever offline or Gemini is unavailable.
- `src/lib/geoUtils.ts`: Haversine distance, ETA estimation, rescue team & facility ranking, 2 km incident clustering, Jaccard duplicate similarity, and hazard-aware evacuation corridor routing.
- `src/lib/offlineDb.ts`: IndexedDB (`resqai_offline_db`) stores for `offline_sos_queue`, `notification_reads`, and `entity_cache`.
- `firestore.rules` & `firestore.indexes.json`: Field-level Firestore security rules and composite indexes.

## 3. Core Data Flows

### Offline-First SOS & Reconnect Sync
1. Citizen submits an SOS (`submitSosReport`).
2. If offline or `forceOfflineOnly`, ResQAI saves an `OfflineSosRecord` into IndexedDB keyed by a deterministic `idempotencyKey`.
3. On browser `online` event or manual sync (`syncOfflineQueueNow`), each queued SOS runs through `analyzeIncidentWithAi` (or deterministic fallback) and creates an incident document with `idempotencyKey` preserved to avoid duplicate records.

### Transactional Dispatch & Resolution
- `verifyAndDispatchIncident` uses `runTransaction(db, ...)` to atomically check that the incident is not already terminal, verify a selected `RescueTeam` is not `OFF_DUTY` or already `DEPLOYED` to another incident, transition the team to `DEPLOYED`, and authorize the team leader UID in `incident.authorizedUids`.
- `updateResponderMissionStatus` uses `runTransaction(db, ...)` to enforce allowed mission states and automatically release the assigned rescue team back to `AVAILABLE` when status becomes `RESOLVED`.

### Deduplicated Profile Initialization
- `ensureUserProfile()` deduplicates concurrent calls (`inFlightProfileEnsure` per `uid`) between `onAuthStateChanged` and `signInWithGoogle()` so first-time logins execute a single atomic creation write without triggering update rule conflicts.
