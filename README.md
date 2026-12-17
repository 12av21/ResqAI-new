# ResQAI – AI Powered Resilient Disaster Response System (Web PWA)

ResQAI is a production-ready React + TypeScript + Express + Firebase Progressive Web Application for resilient emergency reporting, AI-assisted incident triage, live geospatial coordination, rescue unit dispatch, missing-person verification, and offline-first SOS synchronization.

## Core Capabilities

- **Public Website & Preparedness Hub**: Home (`/`), About (`/about`), Features (`/features`), How It Works (`/how-it-works`), Disaster Preparedness Guide (`/preparedness`), Contact (`/contact`), Privacy Policy (`/privacy`), and Google Sign-In (`/login`).
- **Four Role-Based Workspaces (RBAC)**:
  - **Citizen (`/citizen`)**: One-Tap SOS with GPS, Web Speech API voice input, multilingual reporting, compressed photo evidence, IndexedDB offline-first queue + automatic reconnect sync, streaming AI preparedness guide, missing-person registry, road/flood hazard reporting, private family safety contacts, and self-service update/cancel on `SUBMITTED` SOS reports (`/incidents/:id`).
  - **Responder (`/responder`)**: Assigned rescue missions, live status transitions (`EN_ROUTE`, `RESCUE_IN_PROGRESS`, `RESOLVED`) with confirmation safeguards, GPS unit telemetry, safety check-ins, Responder SOS distress beacon (confirmation-guarded), and supply requests.
  - **Authority (`/authority`)**: Multi-filter incident command console, AI disaster risk zone prediction (explicitly labeled as non-forecast estimates), smart rescue/hospital/shelter dispatch using Firestore transactions, duplicate detection & merge, audited priority overrides, responder readiness summary, missing-person verification queue, multilingual emergency broadcasts (confirmation-guarded for `CRITICAL`), hazard verification, supply logistics, and CSV / printable PDF brief exports.
  - **Admin (`/admin`)**: User RBAC directory with search/filters, last-active-Admin lock, and governance confirmation prompts; platform emergency oversight tab; rescue unit & facility creation; configurable AI priority thresholds; regional infrastructure seeding; immutable audit logs; and runtime/offline diagnostics.
- **Geospatial Live Map (`/map`)**: Interactive Leaflet OpenStreetMap view with 1.8 km incident clustering, density circles, blocked-road and flood-zone overlays, rescue unit markers, hospital/shelter capacity markers, and safe evacuation corridor recommendations.
- **Community Volunteer Network (`/volunteers`) & Facilities (`/facilities`)**: Non-privileged volunteer directory, hospital/shelter capacity tracking, and emergency notifications (`/notifications`).

## Scripts

- `npm run dev` — Start full-stack Express + Vite dev server on port `3000`.
- `npm run build` — Build production client bundle (`dist/`).
- `npm run start` — Serve production build with Express on port `3000`.
- `npm run lint` — Run ESLint across TypeScript/React code and Firestore security rules.
- `npm test` — Run the Vitest automated test suite (`tests/resqCore.test.ts`, `tests/server.api.test.ts`, `tests/frontend.ui.test.tsx`).

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, data flows, offline sync, and transactional dispatch.
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) — Express backend endpoints, auth headers, schemas, and error codes.
- [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) — Firebase Auth, Firestore collections, security rules, and composite indexes.
- [SECURITY.md](./SECURITY.md) — RBAC enforcement, PII isolation, server token verification, and rate limiting.
- [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) — Server and optional environment variables.
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Production build, Cloud Run / Node.js hosting, and Firestore rules deployment.
- [TESTING.md](./TESTING.md) — Automated test suites, execution results, and local Firestore Emulator instructions.
