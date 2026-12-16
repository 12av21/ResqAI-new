# ResQAI – AI Powered Resilient Disaster Response System (Web PWA)

An independent, deployable React + TypeScript + Express Progressive Web Application rewritten and expanded from the ResQAI disaster response architecture.

## Core Capabilities

- **Public Emergency Portal**: Home, About, Features, How It Works, Disaster Preparedness Guide, Contact Form, Privacy Policy, and Google Sign-In (`/login`).
- **Four Role-Based Workspaces (RBAC)**:
  - **Citizen (`/citizen`)**: One-Tap SOS with GPS, Web Speech API voice dictation, multilingual reporting, photo compression, IndexedDB offline-first queue + automatic reconnect sync, streaming AI safety guide, missing-person registry, road/flood hazard reporting, and private family safety contacts.
  - **Responder (`/responder`)**: Assigned rescue missions, live status transitions (`EN_ROUTE`, `RESCUE_IN_PROGRESS`, `RESOLVED`), GPS unit telemetry, safety check-in, Responder Distress SOS, and field supply requests.
  - **Authority (`/authority`)**: Multi-filter incident command console, AI disaster risk zone prediction, smart rescue/hospital/shelter dispatch, duplicate detection & merge, audited priority overrides, regional multilingual broadcasts, hazard verification, supply logistics, and CSV / PDF brief exports.
  - **Admin (`/admin`)**: User role management (`CITIZEN`, `RESPONDER`, `AUTHORITY`, `ADMIN`), rescue unit registry, configurable AI triage thresholds, regional infrastructure seeding, and immutable audit logs.
- **Geospatial Live Map (`/map`)**: Interactive Leaflet OpenStreetMap visualization with 1.8 km incident clustering, density heatmap circles, blocked-road and flood-zone overlays, rescue unit pins, hospital/shelter capacity markers, and safe evacuation corridor vectors.
- **Community Volunteer Network (`/volunteers`) & Facilities (`/facilities`)**: Nearby volunteer skills directory with strict non-privileged isolation, real-time hospital bed and shelter tracking, and supply request workflows.

## Architecture & Security

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Lucide React, Leaflet, `vite-plugin-pwa` + IndexedDB offline queue.
- **Backend Proxy (`/server.ts`)**: Express server on port `3000` handling server-side `@google/genai` Interactions API requests, Firebase ID token (RS256) verification, strict input validation, and rate limiting.
- **Database & Auth**: Firebase Authentication (Google Sign-In) and Cloud Firestore with hardened field-level `firestore.rules` and `firebase-blueprint.json`.

## Scripts

- `npm run dev` — Start full-stack Express + Vite dev server on port `3000`.
- `npm run build` — Build production client bundle (`dist/`).
- `npm run start` — Serve production build with Express on port `3000`.
- `npm run lint` — Run ESLint across TypeScript/React code and Firestore security rules (`@firebase/eslint-plugin-security-rules`).
