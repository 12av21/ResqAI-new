# ResQAI Security Architecture & Threat Controls

## 1. Authentication & Token Verification
- **Client Auth**: Google Sign-In via Firebase Authentication (`src/lib/firebase.ts`).
- **Backend API Auth**: Every `/api/ai/*` endpoint verifies the `Authorization: Bearer <token>` Firebase ID token server-side in `server.ts` using RS256 signature verification against Google's official `securetoken@system.gserviceaccount.com` certificates, checking `exp`, `aud`, `iss`, and `sub`.

## 2. Role-Based Access Control (RBAC)
- **Roles**: `CITIZEN`, `RESPONDER`, `AUTHORITY`, `ADMIN`.
- **Self-Escalation Prevention**:
  - New user documents in `firestore.rules` can only create `role == 'CITIZEN'` unless `isBootstrappedAdmin()` matches the verified bootstrapped administrator email (`adarshverma7376@gmail.com`, case-insensitive).
  - Profile self-updates are restricted to `['displayName', 'phone', 'updatedAt']`; `role`, `active`, `email`, and `createdAt` are immutable to the account owner.
  - Last-Active-Admin Protection: Both `ResQContext.tsx` and `AdminDashboardPage.tsx` prevent an administrator from demoting/suspending themselves or removing the sole active `ADMIN`.
- **Suspended Accounts**: `ProtectedRoute` (`src/App.tsx`) and `AppShell` block suspended accounts (`active === false`) from entering any workspace.

## 3. Firestore Security Rules Hardening (`firestore.rules`)
- **Default Deny**: `match /{document=**} { allow read, write: if false; }` at the root.
- **PII & Incident Isolation**:
  - `users/{userId}` restricts reads to the owner, Authority, or Admin.
  - `users/{userId}/safety_contacts` restricts all reads/writes strictly to the owner UID.
  - `incidents/{incidentId}` restricts reads to `reporterId`, `authorizedUids`, Authority, or Admin.
- **Field Whitelisting & State Integrity**:
  - Every `create` and `update` uses `keys().hasAll(...)`, `keys().hasOnly(...)`, or `diff(existing()).affectedKeys().hasOnly(...)`.
  - Responders can only transition `status` and `rescueReport` on incidents where their UID is in `authorizedUids`.
  - Volunteers cannot self-set `verifiedByAuthority: true`.
  - `audit_logs` is strictly append-only (`allow update, delete: if false;`) and readable only by `ADMIN`.
- **Static Rules Linting**: `@firebase/eslint-plugin-security-rules` runs on every `npm run lint`.

## 4. API Hardening & Secret Hygiene
- `GEMINI_API_KEY` is read strictly on the server (`server.ts`) and never bundled into Vite client code (`VITE_*`).
- Express enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- Base64 image payloads are capped at `450,000` characters on AI routes and `300,000` bytes in Firestore rules.
- Per-user sliding rate limits return `HTTP 429` if exceeded.
