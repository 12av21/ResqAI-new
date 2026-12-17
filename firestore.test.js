import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import { test, before, after, beforeEach } from "node:test";
import fs from "node:fs";
import process from "node:process";

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const CITIZEN_UID = "citizen_alice";
const OTHER_CITIZEN_UID = "citizen_bob";
const RESPONDER_UID = "responder_carol";
const AUTHORITY_UID = "authority_dave";
const ADMIN_UID = "admin_root";

const [emulatorHost, emulatorPortStr] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085"
).split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

async function seedRoles() {
  const ts = new Date(Date.now() - 10000);
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("users").doc(CITIZEN_UID).set({
      userId: CITIZEN_UID,
      displayName: "Alice Citizen",
      email: "alice@example.com",
      role: "CITIZEN",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(OTHER_CITIZEN_UID).set({
      userId: OTHER_CITIZEN_UID,
      displayName: "Bob Citizen",
      email: "bob@example.com",
      role: "CITIZEN",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(RESPONDER_UID).set({
      userId: RESPONDER_UID,
      displayName: "Carol Responder",
      email: "carol@resqai.org",
      role: "RESPONDER",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(AUTHORITY_UID).set({
      userId: AUTHORITY_UID,
      displayName: "Dave Authority",
      email: "dave@resqai.gov",
      role: "AUTHORITY",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(ADMIN_UID).set({
      userId: ADMIN_UID,
      displayName: "Root Admin",
      email: "adarshverma7376@gmail.com",
      role: "ADMIN",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    });
  });
}

function validIncidentPayload(reporterId) {
  const ts = new Date(Date.now() - 2000);
  return {
    reporterId,
    reporterName: "Alice Citizen",
    contactInfo: "+1-555-0192",
    title: "Flash flood trapping residents",
    category: "FLOOD",
    description: "Water level rising rapidly on 4th Street, 6 people stranded on rooftop.",
    severityInfo: "Severe flooding, power out",
    affectedPeople: 6,
    locality: "Riverdale Sector 4",
    address: "422 Riverdale Ave",
    latitude: 37.7749,
    longitude: -122.4194,
    priorityLevel: "CRITICAL",
    priorityScore: 92,
    aiSummary: "Six residents stranded on rooftop due to flash flood.",
    aiUrgencyIndicators: ["trapped", "rising water", "power out"],
    aiConfidence: 0.91,
    aiRecommendationReason: "Nearest SwiftWater Alpha team is 1.8km away.",
    aiSource: "GEMINI",
    status: "SUBMITTED",
    verifiedByAuthority: false,
    authorizedUids: [reporterId],
    idempotencyKey: "sos-key-001",
    createdAt: ts,
    updatedAt: ts,
  };
}

test("Unauthenticated requests are denied across collections", async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(db.collection("incidents").where("reporterId", "==", CITIZEN_UID).get());
  await assertFails(db.collection("facilities").where("publicVisible", "==", true).get());
  await assertFails(db.collection("incidents").doc("inc_1").set(validIncidentPayload(CITIZEN_UID)));
});

test("User self-registration enforces CITIZEN role and prevents self-elevation", async () => {
  const ts = new Date(Date.now() - 2000);
  const newDb = testEnv.authenticatedContext("new_user", {
    email: "newuser@example.com",
    email_verified: true,
  }).firestore();

  // Valid CITIZEN creation succeeds
  await assertSucceeds(
    newDb.collection("users").doc("new_user").set({
      userId: "new_user",
      displayName: "New Citizen",
      email: "newuser@example.com",
      role: "CITIZEN",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Attempting to self-assign ADMIN or AUTHORITY fails
  await assertFails(
    newDb.collection("users").doc("new_user_2").set({
      userId: "new_user_2",
      displayName: "Hacker",
      email: "hacker@example.com",
      role: "ADMIN",
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Citizen cannot elevate own role on update
  await assertFails(
    newDb.collection("users").doc("new_user").update({
      role: "ADMIN",
      updatedAt: new Date(Date.now() - 500),
    })
  );
});

test("Citizen SOS create, own query, and cross-citizen PII isolation", async () => {
  await seedRoles();
  const aliceDb = testEnv.authenticatedContext(CITIZEN_UID).firestore();
  const bobDb = testEnv.authenticatedContext(OTHER_CITIZEN_UID).firestore();

  // Alice creates SOS (no @DocumentId id field)
  await assertSucceeds(
    aliceDb.collection("incidents").doc("inc_101").set(validIncidentPayload(CITIZEN_UID))
  );

  // Reject payload containing ghost 'id' field
  await assertFails(
    aliceDb.collection("incidents").doc("inc_102").set({
      ...validIncidentPayload(CITIZEN_UID),
      id: "inc_102",
    })
  );

  // Alice can query her own incidents
  await assertSucceeds(
    aliceDb.collection("incidents").where("reporterId", "==", CITIZEN_UID).get()
  );

  // Bob CANNOT read Alice's incident (contains sensitive contactInfo & address) or run unfiltered list
  await assertFails(bobDb.collection("incidents").doc("inc_101").get());
  await assertFails(bobDb.collection("incidents").get());
});

test("Authority can verify, dispatch, and override AI priority; Responder can update assigned mission", async () => {
  await seedRoles();
  const aliceDb = testEnv.authenticatedContext(CITIZEN_UID).firestore();
  const authorityDb = testEnv.authenticatedContext(AUTHORITY_UID).firestore();
  const responderDb = testEnv.authenticatedContext(RESPONDER_UID).firestore();

  await assertSucceeds(
    aliceDb.collection("incidents").doc("inc_201").set(validIncidentPayload(CITIZEN_UID))
  );

  // Citizen can update own SUBMITTED description/affectedPeople
  await assertSucceeds(
    aliceDb.collection("incidents").doc("inc_201").update({
      description: "Water level now at second floor, 7 people trapped.",
      affectedPeople: 7,
      updatedAt: new Date(Date.now() - 800),
    })
  );

  // Citizen cannot dispatch or verify
  await assertFails(
    aliceDb.collection("incidents").doc("inc_201").update({
      status: "DISPATCHED",
      verifiedByAuthority: true,
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Authority verifies and dispatches to Carol Responder
  await assertSucceeds(
    authorityDb.collection("incidents").doc("inc_201").update({
      status: "DISPATCHED",
      verifiedByAuthority: true,
      assignedTeamId: "team_alpha",
      assignedTeamName: "SwiftWater Alpha",
      assignedResponderId: RESPONDER_UID,
      authorizedUids: [CITIZEN_UID, RESPONDER_UID],
      overrideReason: "Confirmed via emergency call",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Responder queries assigned incidents via authorizedUids and updates status
  await assertSucceeds(
    responderDb.collection("incidents").where("authorizedUids", "==", [CITIZEN_UID, RESPONDER_UID]).get()
  );
  await assertSucceeds(
    responderDb.collection("incidents").where("authorizedUids", "array-contains", RESPONDER_UID).get()
  );
  await assertSucceeds(
    responderDb.collection("incidents").doc("inc_201").update({
      status: "EN_ROUTE",
      rescueReport: "Boat launched, ETA 6 minutes.",
      updatedAt: new Date(Date.now() - 300),
    })
  );
});

test("Missing persons requires Authority/Admin to mark VERIFIED_FOUND", async () => {
  await seedRoles();
  const aliceDb = testEnv.authenticatedContext(CITIZEN_UID).firestore();
  const authorityDb = testEnv.authenticatedContext(AUTHORITY_UID).firestore();
  const ts = new Date(Date.now() - 2000);

  await assertSucceeds(
    aliceDb.collection("missing_persons").doc("mp_1").set({
      reporterId: CITIZEN_UID,
      fullName: "John Doe",
      age: 42,
      gender: "Male",
      physicalDescription: "Blue jacket, silver watch, 5ft10",
      lastKnownLocation: "Central Station",
      latitude: 37.78,
      longitude: -122.41,
      status: "MISSING",
      publicVisible: true,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Citizen CANNOT self-verify as VERIFIED_FOUND
  await assertFails(
    aliceDb.collection("missing_persons").doc("mp_1").update({
      status: "VERIFIED_FOUND",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Authority CAN mark VERIFIED_FOUND with verificationNote
  await assertSucceeds(
    authorityDb.collection("missing_persons").doc("mp_1").update({
      status: "VERIFIED_FOUND",
      aiSimilarityScore: 0.89,
      aiCandidateSummary: "Matched shelter intake photo",
      verificationNote: "Confirmed in person at St. Mary Shelter",
      verifiedByUid: AUTHORITY_UID,
      updatedAt: new Date(Date.now() - 400),
    })
  );
});

test("Admin can manage users and system settings; non-admin cannot", async () => {
  await seedRoles();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "adarshverma7376@gmail.com",
    email_verified: true,
  }).firestore();
  const aliceDb = testEnv.authenticatedContext(CITIZEN_UID).firestore();
  const ts = new Date(Date.now() - 2000);

  // Admin promotes Bob to RESPONDER
  await assertSucceeds(
    adminDb.collection("users").doc(OTHER_CITIZEN_UID).update({
      role: "RESPONDER",
      updatedAt: new Date(Date.now() - 500),
    })
  );

  // Citizen cannot update system settings
  await assertFails(
    aliceDb.collection("system_settings").doc("global").set({
      criticalThreshold: 80,
      highThreshold: 60,
      mediumThreshold: 35,
      autoDuplicateCheck: true,
      geminiTriageEnabled: true,
      maintenanceMode: false,
      updatedBy: CITIZEN_UID,
      updatedAt: ts,
    })
  );

  // Admin can create & update system settings
  await assertSucceeds(
    adminDb.collection("system_settings").doc("global").set({
      criticalThreshold: 80,
      highThreshold: 60,
      mediumThreshold: 35,
      autoDuplicateCheck: true,
      geminiTriageEnabled: true,
      maintenanceMode: false,
      updatedBy: ADMIN_UID,
      updatedAt: ts,
    })
  );
});

test("Suspended accounts are blocked from mutating incidents or team records, and update spoofing is rejected", async () => {
  await seedRoles();
  const aliceDb = testEnv.authenticatedContext(CITIZEN_UID).firestore();
  const bobDb = testEnv.authenticatedContext(OTHER_CITIZEN_UID).firestore();
  const authorityDb = testEnv.authenticatedContext(AUTHORITY_UID).firestore();
  const responderDb = testEnv.authenticatedContext(RESPONDER_UID).firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "adarshverma7376@gmail.com",
    email_verified: true,
  }).firestore();

  await assertSucceeds(
    aliceDb.collection("incidents").doc("inc_301").set(validIncidentPayload(CITIZEN_UID))
  );

  // Bob CANNOT spoof reporterId/authorizedUids on Alice's incident updates subcollection
  await assertFails(
    bobDb.collection("incidents").doc("inc_301").collection("updates").doc("upd_spoof").set({
      incidentId: "inc_301",
      reporterId: OTHER_CITIZEN_UID,
      authorizedUids: [OTHER_CITIZEN_UID],
      authorId: OTHER_CITIZEN_UID,
      authorName: "Bob Spoof",
      authorRole: "CITIZEN",
      message: "Forged update",
      statusSnapshot: "SUBMITTED",
      createdAt: new Date(Date.now() - 400),
    })
  );

  // Authority dispatches Carol, then Admin suspends Carol; suspended Carol cannot update mission
  await assertSucceeds(
    authorityDb.collection("incidents").doc("inc_301").update({
      status: "DISPATCHED",
      verifiedByAuthority: true,
      assignedTeamId: "team_alpha",
      assignedTeamName: "SwiftWater Alpha",
      assignedResponderId: RESPONDER_UID,
      authorizedUids: [CITIZEN_UID, RESPONDER_UID],
      updatedAt: new Date(Date.now() - 350),
    })
  );

  await assertSucceeds(
    adminDb.collection("users").doc(RESPONDER_UID).update({
      active: false,
      updatedAt: new Date(Date.now() - 300),
    })
  );

  await assertFails(
    responderDb.collection("incidents").doc("inc_301").update({
      status: "EN_ROUTE",
      rescueReport: "Suspended responder attempt",
      updatedAt: new Date(Date.now() - 250),
    })
  );

  // Reactivate Carol, resolve incident, then verify Authority can confirm closure but NOT reopen
  await assertSucceeds(
    adminDb.collection("users").doc(RESPONDER_UID).update({
      active: true,
      updatedAt: new Date(Date.now() - 200),
    })
  );
  await assertSucceeds(
    responderDb.collection("incidents").doc("inc_301").update({
      status: "RESOLVED",
      rescueReport: "All residents evacuated safely.",
      updatedAt: new Date(Date.now() - 150),
    })
  );
  await assertSucceeds(
    authorityDb.collection("incidents").doc("inc_301").update({
      verifiedByAuthority: true,
      overrideReason: "Closure confirmed with sector chief",
      updatedAt: new Date(Date.now() - 100),
    })
  );
  await assertFails(
    authorityDb.collection("incidents").doc("inc_301").update({
      status: "DISPATCHED",
      updatedAt: new Date(Date.now() - 50),
    })
  );
});

