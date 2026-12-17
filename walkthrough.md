# Security Summary

During the final production acceptance audit of **ResQAI**, we reviewed every client route, server endpoint, offline cache path, and database security rule (`firestore.rules`). Four real security and workflow gaps were identified and fixed:

1. **Blocked Suspended Accounts at the Database Layer**: Previously, suspended users (`active: false`) were blocked in the web interface, but `hasRole(...)` and write rules in `firestore.rules` did not check `active == true`. Both `hasRole(...)` and all write rules now enforce `active == true` via `isActiveAccount()`, blocking suspended Citizens, Responders, Authorities, and Admins from direct database mutations.
2. **Enforced Parent Ownership Gate on Incident Timeline Updates**: Creating entries in `incidents/{incidentId}/updates/{updateId}` previously trusted the incoming document's `reporterId` and `authorizedUids` fields. It now reads the parent incident document directly to verify that `reporterId` matches the parent incident and that the caller is the reporter, an assigned responder on that specific incident, an active Authority, or an Admin.
3. **Authority Closure Verification on Resolved Incidents**: Authorities can now confirm final closure (`verifiedByAuthority: true`, optional closure audit note) on `RESOLVED` incidents while remaining blocked from reopening closed incidents or altering `MERGED_DUPLICATE` / `REJECTED` records.
4. **Scoped Missing-Person Sighting Leads & Offline Reload Resilience**: Active signed-in users can submit AI sighting leads (`CANDIDATE_FOUND`) on public missing-person records without being able to mark anyone `VERIFIED_FOUND` (which remains restricted to Authority and Admin accounts). Additionally, Firestore persistent local cache and cached user profiles in IndexedDB keep Citizen SOS reporting available across offline page reloads, while automatically revalidating account status upon reconnect.

Review your deployed `firestore.rules` and `firestore.indexes.json` in the Firebase Console before sharing the application broadly.

## PoC Verification

- **Suspended-Account & Cross-Incident Update Checks**: Added automated verification in `tests/acceptanceAudit.test.ts` and `firestore.test.js` proving that suspended accounts (`active == false`), forged `updates` subcollection `reporterId` payloads, and reopening `RESOLVED` incidents as an Authority are rejected by rule definitions, while live Firestore Emulator execution remains pending in an environment with a Java runtime installed.
- **Full Workflow, Offline Queue & AI Fallback Verification**: Verified concurrent sign-in profile initialization (`ensureUserProfile`), the 10-step SOS-to-Authority-closure workflow, IndexedDB SOS queue persistence across simulated reloads, invalid AI payload rejection (`HTTP 400`), rate limiting (`HTTP 429`), unauthenticated endpoint rejection (`HTTP 401`), and deterministic fallback when Gemini is unconfigured or unreachable (`HTTP 503`/`502`).
