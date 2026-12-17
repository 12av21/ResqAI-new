# Firebase Setup & Firestore Data Model

## 1. Provisioned Firebase Project

- **Project ID**: `gen-lang-client-0158654713` (configured in `firebase-applet-config.json`)
- **Firestore Database ID**: `ai-studio-resqainew-d2ba1536-69e1-4110-bd04-6e3190a02c1f`
- **Authentication Provider**: Firebase Auth (`GoogleAuthProvider`)

## 2. Firestore Collections

| Collection | Purpose | Primary Access |
|---|---|---|
| `users/{uid}` | User profiles, role (`CITIZEN`, `RESPONDER`, `AUTHORITY`, `ADMIN`), active flag | Owner read/profile edit; Authority/Admin read; Admin RBAC updates |
| `users/{uid}/safety_contacts/{id}` | Private emergency contacts per citizen | Strictly owner (`request.auth.uid == userId`) |
| `incidents/{id}` | Citizen & Responder SOS reports, triage metadata, assignment | Reporter, authorized responder UIDs, Authority, Admin |
| `incidents/{id}/updates/{updateId}` | Append-only dispatch & rescue timeline entries | Authorized incident participants, Responder, Authority, Admin |
| `rescue_teams/{id}` | Rescue unit roster, skills, GPS coordinates, availability | Signed-in read (publicVisible); Authority/Admin write; Leader telemetry update |
| `facilities/{id}` | Hospitals & shelters with live bed/space counts | Signed-in read (publicVisible); Authority/Admin write |
| `missing_persons/{id}` | Missing-person profiles, AI sighting comparison, verification | Signed-in read; Reporter create/update; Authority/Admin verify |
| `hazard_reports/{id}` | Blocked roads, flood zones, damaged infra, safe zones | Signed-in create/read; Authority/Admin verify; Reporter status edit |
| `emergency_broadcasts/{id}` | Multilingual regional emergency alerts | Signed-in read; Authority/Admin create/update |
| `volunteers/{uid}` | Community volunteer directory (`verifiedByAuthority` isolated) | Signed-in read; Owner profile edit; Authority/Admin verify & assign |
| `supply_requests/{id}` | Field equipment & supply requests | Signed-in create/read; Authority/Admin status updates |
| `system_settings/global` | Priority score thresholds (`CRITICAL`, `HIGH`, `MEDIUM`) & AI flags | Signed-in read (`global`); Admin write |
| `audit_logs/{id}` | Immutable governance & triage override audit trail | Create by signed-in actor (`actorId == uid`); Read by Admin only; Update/Delete denied |

## 3. Deploying Rules & Indexes

Both `firestore.rules` and `firestore.indexes.json` are wired in `firebase.json`.

To deploy rules via Firebase CLI from a local workstation:
```bash
firebase deploy --only firestore:rules,firestore:indexes --project gen-lang-client-0158654713
```
