import {
  collection,
  deleteField,
  doc,
  DocumentData,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  type UpdateData,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AuditLog,
  DEFAULT_SYSTEM_SETTINGS,
  Facility,
  FacilityStatus,
  FacilityType,
  Incident,
  INCIDENT_STATUS_LABELS,
  IncidentStatus,
  IncidentUpdate,
  MissingPerson,
  MissingStatus,
  parseDisasterCategory,
  parseIncidentStatus,
  parsePriorityLevel,
  parseTeamAvailability,
  parseUserRole,
  PriorityLevel,
  RescueTeam,
  SystemSettings,
  TeamAvailability,
  UserProfile,
  UserRole,
} from '../types/domain';

const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  'adarshverma7376@gmail.com',
  'adarshverma7377@gmail.com',
]);

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('User must be signed in with Google before accessing Firestore.');
  }
  return uid;
}

function mapUserProfile(id: string, data: DocumentData): UserProfile {
  return {
    id,
    userId: String(data.userId ?? id),
    displayName: String(data.displayName ?? 'ResQAI User'),
    email: String(data.email ?? ''),
    phone: data.phone ? String(data.phone) : null,
    role: parseUserRole(data.role),
    department: data.department ? String(data.department) : null,
    region: data.region ? String(data.region) : null,
    active: data.active !== false,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapIncident(id: string, data: DocumentData): Incident {
  return {
    id,
    reporterId: String(data.reporterId ?? ''),
    reporterName: String(data.reporterName ?? 'Citizen'),
    contactInfo: String(data.contactInfo ?? ''),
    title: String(data.title ?? ''),
    category: parseDisasterCategory(data.category),
    description: String(data.description ?? ''),
    severityInfo: String(data.severityInfo ?? ''),
    affectedPeople: Number(data.affectedPeople ?? 0),
    locality: String(data.locality ?? ''),
    address: String(data.address ?? ''),
    latitude: Number(data.latitude ?? 0),
    longitude: Number(data.longitude ?? 0),
    evidenceBase64: data.evidenceBase64 ?? null,
    evidenceLabel: data.evidenceLabel ?? null,
    priorityLevel: parsePriorityLevel(data.priorityLevel),
    priorityScore: Number(data.priorityScore ?? 50),
    aiSummary: String(data.aiSummary ?? ''),
    aiUrgencyIndicators: Array.isArray(data.aiUrgencyIndicators) ? data.aiUrgencyIndicators : [],
    aiConfidence: Number(data.aiConfidence ?? 0.7),
    aiRecommendedHospitalId: data.aiRecommendedHospitalId ?? null,
    aiRecommendedShelterId: data.aiRecommendedShelterId ?? null,
    aiRecommendedTeamId: data.aiRecommendedTeamId ?? null,
    aiRecommendationReason: String(data.aiRecommendationReason ?? ''),
    aiSource: data.aiSource === 'GEMINI' ? 'GEMINI' : 'FALLBACK_RULES',
    possibleDuplicateOfId: data.possibleDuplicateOfId ?? null,
    duplicateSimilarityNote: data.duplicateSimilarityNote ?? null,
    status: parseIncidentStatus(data.status),
    verifiedByAuthority: Boolean(data.verifiedByAuthority),
    overrideReason: data.overrideReason ?? null,
    assignedTeamId: data.assignedTeamId ?? null,
    assignedTeamName: data.assignedTeamName ?? null,
    assignedResponderId: data.assignedResponderId ?? null,
    recommendedHospitalId: data.recommendedHospitalId ?? null,
    recommendedShelterId: data.recommendedShelterId ?? null,
    authorizedUids: Array.isArray(data.authorizedUids) ? data.authorizedUids : [],
    idempotencyKey: String(data.idempotencyKey ?? ''),
    rescueReport: data.rescueReport ?? null,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapIncidentUpdate(id: string, data: DocumentData): IncidentUpdate {
  return {
    id,
    incidentId: String(data.incidentId ?? ''),
    reporterId: String(data.reporterId ?? ''),
    authorizedUids: Array.isArray(data.authorizedUids) ? data.authorizedUids : [],
    authorId: String(data.authorId ?? ''),
    authorName: String(data.authorName ?? 'Operator'),
    authorRole: parseUserRole(data.authorRole),
    message: String(data.message ?? ''),
    statusSnapshot: String(data.statusSnapshot ?? IncidentStatus.SUBMITTED),
    createdAt: data.createdAt ?? null,
  };
}

function mapRescueTeam(id: string, data: DocumentData): RescueTeam {
  return {
    id,
    teamName: String(data.teamName ?? ''),
    leaderUid: String(data.leaderUid ?? ''),
    capabilities: Array.isArray(data.capabilities) ? data.capabilities : [],
    memberCount: Number(data.memberCount ?? 1),
    availabilityStatus: parseTeamAvailability(data.availabilityStatus),
    latitude: Number(data.latitude ?? 0),
    longitude: Number(data.longitude ?? 0),
    currentIncidentId: data.currentIncidentId ?? null,
    contactChannel: String(data.contactChannel ?? ''),
    publicVisible: data.publicVisible !== false,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapFacility(id: string, data: DocumentData): Facility {
  return {
    id,
    name: String(data.name ?? ''),
    facilityType:
      String(data.facilityType).toUpperCase() === FacilityType.HOSPITAL
        ? FacilityType.HOSPITAL
        : FacilityType.SHELTER,
    address: String(data.address ?? ''),
    latitude: Number(data.latitude ?? 0),
    longitude: Number(data.longitude ?? 0),
    contactNumber: String(data.contactNumber ?? ''),
    totalCapacity: Number(data.totalCapacity ?? 100),
    availableUnits: Number(data.availableUnits ?? 0),
    emergencyCapabilities: Array.isArray(data.emergencyCapabilities)
      ? data.emergencyCapabilities
      : [],
    operationalStatus: (data.operationalStatus as FacilityStatus) || FacilityStatus.OPEN,
    publicVisible: data.publicVisible !== false,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapMissingPerson(id: string, data: DocumentData): MissingPerson {
  return {
    id,
    reporterId: String(data.reporterId ?? ''),
    fullName: String(data.fullName ?? ''),
    age: Number(data.age ?? 0),
    gender: String(data.gender ?? 'Unspecified'),
    physicalDescription: String(data.physicalDescription ?? ''),
    lastKnownLocation: String(data.lastKnownLocation ?? ''),
    latitude: Number(data.latitude ?? 0),
    longitude: Number(data.longitude ?? 0),
    photoBase64: data.photoBase64 ?? null,
    status: (data.status as MissingStatus) || MissingStatus.MISSING,
    aiCandidateSummary: data.aiCandidateSummary ?? null,
    aiSimilarityScore:
      typeof data.aiSimilarityScore === 'number' ? data.aiSimilarityScore : null,
    verificationNote: data.verificationNote ?? null,
    verifiedByUid: data.verifiedByUid ?? null,
    publicVisible: data.publicVisible !== false,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapAuditLog(id: string, data: DocumentData): AuditLog {
  return {
    id,
    actorId: String(data.actorId ?? ''),
    actorEmail: String(data.actorEmail ?? ''),
    actorRole: parseUserRole(data.actorRole),
    action: String(data.action ?? ''),
    targetType: String(data.targetType ?? ''),
    targetId: String(data.targetId ?? ''),
    details: String(data.details ?? ''),
    createdAt: data.createdAt ?? null,
  };
}

function randomShortId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

const inFlightProfileEnsure = new Map<string, Promise<UserProfile>>();

export async function ensureUserProfile(overrides?: {
  displayName?: string;
  phone?: string | null;
}): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');

  const existingPromise = inFlightProfileEnsure.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<UserProfile> => {
    const path = `users/${user.uid}`;
    const docRef = doc(db, 'users', user.uid);

    let snap;
    try {
      snap = await getDoc(docRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }

    if (snap.exists()) {
      return mapUserProfile(snap.id, snap.data());
    }

    const emailLower = (user.email || '').trim().toLowerCase();
    const initialRole =
      BOOTSTRAPPED_ADMIN_EMAILS.has(emailLower) && user.emailVerified
        ? UserRole.ADMIN
        : UserRole.CITIZEN;

    const cleanName = (
      overrides?.displayName?.trim() ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'ResQAI User'
    ).slice(0, 80);

    const cleanPhone = overrides?.phone?.trim()
      ? overrides.phone.trim().slice(0, 30)
      : null;

    const profile: UserProfile = {
      id: user.uid,
      userId: user.uid,
      displayName: cleanName,
      email: (user.email || 'user@resqai.app').slice(0, 120),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      role: initialRole,
      active: true,
    };

    try {
      const payload: Record<string, unknown> = {
        userId: profile.userId,
        displayName: profile.displayName,
        email: profile.email,
        role: profile.role,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanPhone) {
        payload.phone = cleanPhone;
      }
      await setDoc(docRef, payload);
      return profile;
    } catch (err) {
      // Recover cleanly if another concurrent tab/listener created the user record first
      try {
        const retrySnap = await getDoc(docRef);
        if (retrySnap.exists()) {
          return mapUserProfile(retrySnap.id, retrySnap.data());
        }
      } catch {
        // Fall through to structured error reporting
      }
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  })();

  inFlightProfileEnsure.set(user.uid, task);
  try {
    return await task;
  } finally {
    inFlightProfileEnsure.delete(user.uid);
  }
}

export function observeCurrentUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? mapUserProfile(snap.id, snap.data()) : null);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function observeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'users'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapUserProfile(d.id, d.data())));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'users');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function updateOwnProfile(
  displayName: string,
  phone: string | null
): Promise<void> {
  const uid = requireUid();
  const path = `users/${uid}`;
  try {
    const payload: UpdateData<DocumentData> = {
      displayName: displayName.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (phone && phone.trim().length > 0) {
      payload.phone = phone.trim().slice(0, 30);
    } else {
      payload.phone = null;
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserRoleAndStatus(
  targetUid: string,
  newRole: UserRole,
  active: boolean,
  actorProfile: UserProfile
): Promise<void> {
  requireUid();
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role: newRole,
      active,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      actorProfile,
      'UPDATE_USER_RBAC',
      'USER',
      targetUid,
      `Assigned role ${newRole}, active=${active}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function observeMyIncidents(
  uid: string,
  onData: (incidents: Incident[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'incidents'), where('reporterId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapIncident(d.id, d.data()))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'incidents(reporterId)');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function observeAssignedIncidents(
  uid: string,
  onData: (incidents: Incident[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, 'incidents'),
    where('authorizedUids', 'array-contains', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapIncident(d.id, d.data()))
        .sort((a, b) => b.priorityScore - a.priorityScore);
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'incidents(authorizedUids)');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function observeAllIncidents(
  onData: (incidents: Incident[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'incidents'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapIncident(d.id, d.data()))
        .sort((a, b) => b.priorityScore - a.priorityScore);
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'incidents(all)');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export function observeIncidentUpdates(
  uid: string,
  incidentId: string,
  allowAllForCommand: boolean,
  onData: (updates: IncidentUpdate[]) => void
): () => void {
  const path = `incidents/${incidentId}/updates`;
  const colRef = collection(db, 'incidents', incidentId, 'updates');
  const q = allowAllForCommand
    ? query(colRef, limit(50))
    : query(colRef, where('authorizedUids', 'array-contains', uid), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapIncidentUpdate(d.id, d.data()))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => {
      console.warn(`Unable to observe ${path}:`, err.message);
    }
  );
}

export async function submitIncidentOnline(
  incident: Omit<Incident, 'id' | 'createdAt' | 'updatedAt'>,
  actorRole: UserRole
): Promise<string> {
  const uid = requireUid();
  const safeKey = incident.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 110);
  const docId = `inc_${safeKey}`;
  const path = `incidents/${docId}`;
  const authorizedUids = Array.from(new Set([...incident.authorizedUids, uid])).slice(0, 10);

  const payload: Record<string, unknown> = {
    reporterId: uid,
    reporterName: (incident.reporterName || 'Citizen').slice(0, 80),
    contactInfo: (incident.contactInfo || 'Not provided').slice(0, 120),
    title: incident.title.slice(0, 140),
    category: incident.category,
    description: incident.description.slice(0, 2000),
    severityInfo: (incident.severityInfo || 'Standard').slice(0, 200),
    affectedPeople: Math.max(0, Math.min(1_000_000, Math.round(incident.affectedPeople))),
    locality: incident.locality.slice(0, 120),
    address: incident.address.slice(0, 250),
    latitude: Math.max(-90, Math.min(90, incident.latitude)),
    longitude: Math.max(-180, Math.min(180, incident.longitude)),
    priorityLevel: incident.priorityLevel,
    priorityScore: Math.max(0, Math.min(100, Math.round(incident.priorityScore))),
    aiSummary: incident.aiSummary.slice(0, 1000),
    aiUrgencyIndicators: incident.aiUrgencyIndicators.slice(0, 10).map((s) => s.slice(0, 100)),
    aiConfidence: Math.max(0, Math.min(1, incident.aiConfidence)),
    aiRecommendationReason: incident.aiRecommendationReason.slice(0, 1000),
    aiSource: incident.aiSource === 'GEMINI' ? 'GEMINI' : 'FALLBACK_RULES',
    status: IncidentStatus.SUBMITTED,
    verifiedByAuthority: false,
    authorizedUids,
    idempotencyKey: incident.idempotencyKey.slice(0, 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (incident.evidenceBase64 && incident.evidenceBase64.length <= 300_000) {
    payload.evidenceBase64 = incident.evidenceBase64;
  }
  if (incident.evidenceLabel?.trim()) {
    payload.evidenceLabel = incident.evidenceLabel.trim().slice(0, 140);
  }
  if (incident.aiRecommendedHospitalId?.trim()) {
    payload.aiRecommendedHospitalId = incident.aiRecommendedHospitalId.trim().slice(0, 128);
    payload.recommendedHospitalId = incident.aiRecommendedHospitalId.trim().slice(0, 128);
  }
  if (incident.aiRecommendedShelterId?.trim()) {
    payload.aiRecommendedShelterId = incident.aiRecommendedShelterId.trim().slice(0, 128);
    payload.recommendedShelterId = incident.aiRecommendedShelterId.trim().slice(0, 128);
  }
  if (incident.aiRecommendedTeamId?.trim()) {
    payload.aiRecommendedTeamId = incident.aiRecommendedTeamId.trim().slice(0, 128);
  }
  if (incident.possibleDuplicateOfId?.trim()) {
    payload.possibleDuplicateOfId = incident.possibleDuplicateOfId.trim().slice(0, 128);
  }
  if (incident.duplicateSimilarityNote?.trim()) {
    payload.duplicateSimilarityNote = incident.duplicateSimilarityNote.trim().slice(0, 500);
  }

  try {
    await setDoc(doc(db, 'incidents', docId), payload);
    const updId = randomShortId('upd');
    await setDoc(doc(db, 'incidents', docId, 'updates', updId), {
      incidentId: docId,
      reporterId: uid,
      authorizedUids,
      authorId: uid,
      authorName: payload.reporterName,
      authorRole: actorRole,
      message: `SOS report received (${incident.priorityLevel}, score ${Math.round(incident.priorityScore)}/100 via ${incident.aiSource}).`,
      statusSnapshot: IncidentStatus.SUBMITTED,
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateOwnSubmittedIncident(params: {
  incidentId: string;
  description: string;
  affectedPeople: number;
  severityInfo: string;
  cancel?: boolean;
}): Promise<void> {
  const uid = requireUid();
  const path = `incidents/${params.incidentId}`;
  const docRef = doc(db, 'incidents', params.incidentId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) throw new Error('Incident record not found.');
      const data = snap.data();
      if (data.reporterId !== uid) throw new Error('Only the original reporter can modify this SOS.');
      if (data.status !== IncidentStatus.SUBMITTED) {
        throw new Error('Incident can only be edited or cancelled before Authority verification/dispatch.');
      }
      tx.update(docRef, {
        description: params.description.trim().slice(0, 2000),
        affectedPeople: Math.max(0, Math.min(1_000_000, Math.round(params.affectedPeople))),
        severityInfo: (params.severityInfo.trim() || 'Standard').slice(0, 200),
        status: params.cancel ? IncidentStatus.REJECTED : IncidentStatus.SUBMITTED,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function verifyAndDispatchIncident(params: {
  incident: Incident;
  newStatus: IncidentStatus;
  overridePriority?: PriorityLevel | null;
  overrideScore?: number | null;
  overrideReason?: string | null;
  team?: RescueTeam | null;
  hospitalId?: string | null;
  shelterId?: string | null;
  mergeDuplicateIntoId?: string | null;
  actorProfile: UserProfile;
}): Promise<void> {
  const {
    incident,
    newStatus,
    overridePriority,
    overrideScore,
    overrideReason,
    team,
    hospitalId,
    shelterId,
    mergeDuplicateIntoId,
    actorProfile,
  } = params;
  const uid = requireUid();
  const path = `incidents/${incident.id}`;
  const incRef = doc(db, 'incidents', incident.id);
  const teamRef = team ? doc(db, 'rescue_teams', team.id) : null;

  try {
    let finalAuthorizedUids: string[] = [];
    let isClosureVerification = false;
    await runTransaction(db, async (tx) => {
      const incSnap = await tx.get(incRef);
      if (!incSnap.exists()) throw new Error('Incident no longer exists.');
      const current = incSnap.data();
      const currentStatus = parseIncidentStatus(current.status);
      isClosureVerification =
        currentStatus === IncidentStatus.RESOLVED &&
        newStatus === IncidentStatus.RESOLVED &&
        (actorProfile.role === UserRole.AUTHORITY || actorProfile.role === UserRole.ADMIN);

      if (
        !isClosureVerification &&
        actorProfile.role !== UserRole.ADMIN &&
        (currentStatus === IncidentStatus.RESOLVED ||
          currentStatus === IncidentStatus.MERGED_DUPLICATE ||
          currentStatus === IncidentStatus.REJECTED)
      ) {
        throw new Error(`Incident is already ${currentStatus} and cannot be modified.`);
      }

      if (isClosureVerification) {
        finalAuthorizedUids = Array.isArray(current.authorizedUids) ? current.authorizedUids : [];
        const closureUpdates: UpdateData<DocumentData> = {
          verifiedByAuthority: true,
          updatedAt: serverTimestamp(),
        };
        if (overrideReason?.trim()) {
          closureUpdates.overrideReason = overrideReason.trim().slice(0, 500);
        }
        tx.update(incRef, closureUpdates);
        return;
      }

      if (team && teamRef) {
        const teamSnap = await tx.get(teamRef);
        if (!teamSnap.exists()) throw new Error('Selected rescue team does not exist.');
        const teamData = teamSnap.data();
        if (teamData.availabilityStatus === TeamAvailability.OFF_DUTY) {
          throw new Error(`Team ${team.teamName} is OFF_DUTY and cannot be dispatched.`);
        }
        if (
          teamData.availabilityStatus === TeamAvailability.DEPLOYED &&
          teamData.currentIncidentId &&
          teamData.currentIncidentId !== incident.id
        ) {
          throw new Error(`Team ${team.teamName} is currently deployed on another active incident.`);
        }
      }

      const existingAuth: string[] = Array.isArray(current.authorizedUids)
        ? current.authorizedUids
        : [];
      finalAuthorizedUids = Array.from(
        new Set([
          ...existingAuth,
          ...(current.reporterId ? [String(current.reporterId)] : []),
          ...(team?.leaderUid ? [team.leaderUid] : []),
        ])
      ).slice(0, 10);

      const updates: UpdateData<DocumentData> = {
        status: newStatus,
        verifiedByAuthority: true,
        authorizedUids: finalAuthorizedUids,
        updatedAt: serverTimestamp(),
      };

      if (overridePriority) updates.priorityLevel = overridePriority;
      if (typeof overrideScore === 'number') {
        updates.priorityScore = Math.max(0, Math.min(100, Math.round(overrideScore)));
      }
      if (overrideReason?.trim()) updates.overrideReason = overrideReason.trim().slice(0, 500);
      if (team) {
        updates.assignedTeamId = team.id;
        updates.assignedTeamName = team.teamName.slice(0, 100);
        updates.assignedResponderId = team.leaderUid;
      }
      if (hospitalId?.trim()) updates.recommendedHospitalId = hospitalId.trim();
      if (shelterId?.trim()) updates.recommendedShelterId = shelterId.trim();
      if (mergeDuplicateIntoId?.trim()) updates.possibleDuplicateOfId = mergeDuplicateIntoId.trim();

      tx.update(incRef, updates);

      if (team && teamRef) {
        tx.update(teamRef, {
          availabilityStatus: TeamAvailability.DEPLOYED,
          currentIncidentId: incident.id,
          updatedAt: serverTimestamp(),
        });
      }
    });

    const logMsg = isClosureVerification
      ? [
          'Closure verified by Authority Command',
          overrideReason?.trim() ? `Note: ${overrideReason.trim()}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          `Status set to ${INCIDENT_STATUS_LABELS[newStatus]}`,
          team ? `Dispatched ${team.teamName}` : null,
          overrideReason?.trim() ? `Override: ${overrideReason.trim()}` : null,
        ]
          .filter(Boolean)
          .join(' · ');

    await setDoc(doc(db, 'incidents', incident.id, 'updates', randomShortId('upd')), {
      incidentId: incident.id,
      reporterId: incident.reporterId,
      authorizedUids: finalAuthorizedUids.length > 0 ? finalAuthorizedUids : incident.authorizedUids,
      authorId: uid,
      authorName: actorProfile.displayName.slice(0, 80),
      authorRole: actorProfile.role,
      message: logMsg.slice(0, 500),
      statusSnapshot: newStatus,
      createdAt: serverTimestamp(),
    });

    await recordAuditLog(
      actorProfile,
      isClosureVerification ? 'INCIDENT_CLOSURE_VERIFIED' : `INCIDENT_${newStatus}`,
      'INCIDENT',
      incident.id,
      logMsg
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateResponderMissionStatus(params: {
  incident: Incident;
  newStatus: IncidentStatus;
  rescueReport: string;
  actorProfile: UserProfile;
}): Promise<void> {
  const { incident, newStatus, rescueReport, actorProfile } = params;
  const uid = requireUid();
  const path = `incidents/${incident.id}`;
  const incRef = doc(db, 'incidents', incident.id);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(incRef);
      if (!snap.exists()) throw new Error('Incident no longer exists.');
      const current = snap.data();
      const currentStatus = parseIncidentStatus(current.status);
      if (
        currentStatus !== IncidentStatus.DISPATCHED &&
        currentStatus !== IncidentStatus.EN_ROUTE &&
        currentStatus !== IncidentStatus.RESCUE_IN_PROGRESS
      ) {
        throw new Error(`Cannot transition incident from ${currentStatus} to ${newStatus}.`);
      }

      const updates: UpdateData<DocumentData> = {
        status: newStatus,
        updatedAt: serverTimestamp(),
      };
      if (rescueReport.trim().length > 0) {
        updates.rescueReport = rescueReport.trim().slice(0, 1000);
      }
      tx.update(incRef, updates);

      if (newStatus === IncidentStatus.RESOLVED && current.assignedTeamId) {
        const teamRef = doc(db, 'rescue_teams', String(current.assignedTeamId));
        const teamSnap = await tx.get(teamRef);
        if (teamSnap.exists()) {
          tx.update(teamRef, {
            availabilityStatus: TeamAvailability.AVAILABLE,
            currentIncidentId: deleteField(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });

    const updateAuthorizedUids = Array.from(
      new Set([
        ...incident.authorizedUids,
        ...(incident.reporterId ? [incident.reporterId] : []),
        uid,
      ])
    ).slice(0, 10);

    await setDoc(doc(db, 'incidents', incident.id, 'updates', randomShortId('upd')), {
      incidentId: incident.id,
      reporterId: incident.reporterId,
      authorizedUids: updateAuthorizedUids,
      authorId: uid,
      authorName: actorProfile.displayName.slice(0, 80),
      authorRole: actorProfile.role,
      message: `Responder update (${INCIDENT_STATUS_LABELS[newStatus]}): ${rescueReport.trim() || 'Mission status updated'}`.slice(
        0,
        500
      ),
      statusSnapshot: newStatus,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function observeRescueTeams(
  onData: (teams: RescueTeam[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'rescue_teams'), where('publicVisible', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapRescueTeam(d.id, d.data())));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'rescue_teams');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveRescueTeam(
  team: Omit<RescueTeam, 'createdAt' | 'updatedAt'>,
  actorProfile: UserProfile
): Promise<void> {
  requireUid();
  const docId = team.id?.trim() || randomShortId('team');
  const path = `rescue_teams/${docId}`;
  try {
    if (!team.id?.trim()) {
      const payload: Record<string, unknown> = {
        teamName: team.teamName.slice(0, 80),
        leaderUid: team.leaderUid.slice(0, 128),
        capabilities: team.capabilities.slice(0, 10).map((c) => c.slice(0, 60)),
        memberCount: Math.max(1, Math.min(200, Math.round(team.memberCount))),
        availabilityStatus: team.availabilityStatus,
        latitude: Math.max(-90, Math.min(90, team.latitude)),
        longitude: Math.max(-180, Math.min(180, team.longitude)),
        contactChannel: team.contactChannel.slice(0, 80),
        publicVisible: team.publicVisible,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (team.currentIncidentId?.trim()) {
        payload.currentIncidentId = team.currentIncidentId.trim();
      }
      await setDoc(doc(db, 'rescue_teams', docId), payload);
    } else {
      await updateDoc(doc(db, 'rescue_teams', docId), {
        teamName: team.teamName.slice(0, 80),
        availabilityStatus: team.availabilityStatus,
        memberCount: Math.max(1, Math.min(200, Math.round(team.memberCount))),
        capabilities: team.capabilities.slice(0, 10).map((c) => c.slice(0, 60)),
        latitude: Math.max(-90, Math.min(90, team.latitude)),
        longitude: Math.max(-180, Math.min(180, team.longitude)),
        contactChannel: team.contactChannel.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog(
      actorProfile,
      'UPSERT_RESCUE_TEAM',
      'RESCUE_TEAM',
      docId,
      `Saved team ${team.teamName}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateTeamTelemetry(
  teamId: string,
  availability: TeamAvailability,
  lat: number,
  lon: number
): Promise<void> {
  requireUid();
  const path = `rescue_teams/${teamId}`;
  try {
    await updateDoc(doc(db, 'rescue_teams', teamId), {
      availabilityStatus: availability,
      latitude: Math.max(-90, Math.min(90, lat)),
      longitude: Math.max(-180, Math.min(180, lon)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function observeFacilities(
  onData: (facilities: Facility[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'facilities'), where('publicVisible', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapFacility(d.id, d.data())));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'facilities');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveFacility(
  facility: Omit<Facility, 'createdAt' | 'updatedAt'>,
  actorProfile: UserProfile
): Promise<void> {
  requireUid();
  const docId = facility.id?.trim() || randomShortId('fac');
  const path = `facilities/${docId}`;
  try {
    if (!facility.id?.trim()) {
      await setDoc(doc(db, 'facilities', docId), {
        name: facility.name.slice(0, 120),
        facilityType: facility.facilityType,
        address: facility.address.slice(0, 250),
        latitude: Math.max(-90, Math.min(90, facility.latitude)),
        longitude: Math.max(-180, Math.min(180, facility.longitude)),
        contactNumber: facility.contactNumber.slice(0, 40),
        totalCapacity: Math.max(1, Math.min(100_000, Math.round(facility.totalCapacity))),
        availableUnits: Math.max(0, Math.min(100_000, Math.round(facility.availableUnits))),
        emergencyCapabilities: facility.emergencyCapabilities.slice(0, 10).map((c) => c.slice(0, 60)),
        operationalStatus: facility.operationalStatus,
        publicVisible: facility.publicVisible,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'facilities', docId), {
        name: facility.name.slice(0, 120),
        facilityType: facility.facilityType,
        address: facility.address.slice(0, 250),
        latitude: Math.max(-90, Math.min(90, facility.latitude)),
        longitude: Math.max(-180, Math.min(180, facility.longitude)),
        contactNumber: facility.contactNumber.slice(0, 40),
        totalCapacity: Math.max(1, Math.min(100_000, Math.round(facility.totalCapacity))),
        availableUnits: Math.max(0, Math.min(100_000, Math.round(facility.availableUnits))),
        operationalStatus: facility.operationalStatus,
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog(
      actorProfile,
      'UPSERT_FACILITY',
      'FACILITY',
      docId,
      `Saved ${facility.facilityType} ${facility.name}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function observeMissingPersons(
  onData: (persons: MissingPerson[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'missing_persons'), where('publicVisible', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapMissingPerson(d.id, d.data()))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'missing_persons');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function createMissingPerson(
  person: Omit<MissingPerson, 'id' | 'reporterId' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const uid = requireUid();
  const docId = randomShortId('mp');
  const path = `missing_persons/${docId}`;
  const payload: Record<string, unknown> = {
    reporterId: uid,
    fullName: person.fullName.slice(0, 100),
    age: Math.max(0, Math.min(130, Math.round(person.age))),
    gender: person.gender.slice(0, 30),
    physicalDescription: person.physicalDescription.slice(0, 1000),
    lastKnownLocation: person.lastKnownLocation.slice(0, 200),
    latitude: Math.max(-90, Math.min(90, person.latitude)),
    longitude: Math.max(-180, Math.min(180, person.longitude)),
    status: MissingStatus.MISSING,
    publicVisible: person.publicVisible,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (person.photoBase64 && person.photoBase64.length <= 300_000) {
    payload.photoBase64 = person.photoBase64;
  }

  try {
    await setDoc(doc(db, 'missing_persons', docId), payload);
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function recordMissingPersonAiCandidate(
  personId: string,
  similarityScore: number,
  candidateSummary: string
): Promise<void> {
  requireUid();
  const path = `missing_persons/${personId}`;
  try {
    await updateDoc(doc(db, 'missing_persons', personId), {
      status: MissingStatus.CANDIDATE_FOUND,
      aiSimilarityScore: Math.max(0, Math.min(1, similarityScore)),
      aiCandidateSummary: candidateSummary.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function verifyMissingPersonMatch(
  personId: string,
  confirmFound: boolean,
  verificationNote: string,
  actorProfile: UserProfile
): Promise<void> {
  const uid = requireUid();
  const path = `missing_persons/${personId}`;
  const status = confirmFound ? MissingStatus.VERIFIED_FOUND : MissingStatus.MISSING;
  try {
    await updateDoc(doc(db, 'missing_persons', personId), {
      status,
      verificationNote: verificationNote.slice(0, 500),
      verifiedByUid: uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      actorProfile,
      'VERIFY_MISSING_PERSON',
      'MISSING_PERSON',
      personId,
      `Set ${status}: ${verificationNote}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function observeSystemSettings(
  onData: (settings: SystemSettings) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    doc(db, 'system_settings', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SYSTEM_SETTINGS);
        return;
      }
      const d = snap.data();
      onData({
        id: 'global',
        criticalThreshold: Number(d.criticalThreshold ?? 80),
        highThreshold: Number(d.highThreshold ?? 55),
        mediumThreshold: Number(d.mediumThreshold ?? 30),
        autoDuplicateCheck: d.autoDuplicateCheck !== false,
        geminiTriageEnabled: d.geminiTriageEnabled !== false,
        maintenanceMode: Boolean(d.maintenanceMode),
        updatedBy: String(d.updatedBy ?? ''),
        updatedAt: d.updatedAt ?? null,
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, 'system_settings/global');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function updateSystemSettings(
  settings: SystemSettings,
  actorProfile: UserProfile
): Promise<void> {
  const uid = requireUid();
  const path = 'system_settings/global';
  try {
    await setDoc(doc(db, 'system_settings', 'global'), {
      criticalThreshold: Math.max(50, Math.min(95, Math.round(settings.criticalThreshold))),
      highThreshold: Math.max(30, Math.min(75, Math.round(settings.highThreshold))),
      mediumThreshold: Math.max(10, Math.min(50, Math.round(settings.mediumThreshold))),
      autoDuplicateCheck: settings.autoDuplicateCheck,
      geminiTriageEnabled: settings.geminiTriageEnabled,
      maintenanceMode: settings.maintenanceMode,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      actorProfile,
      'UPDATE_SYSTEM_SETTINGS',
      'SYSTEM_SETTINGS',
      'global',
      'Updated AI priority thresholds and system controls'
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function observeAuditLogs(
  onData: (logs: AuditLog[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'audit_logs'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapAuditLog(d.id, d.data()))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'audit_logs');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function recordAuditLog(
  actorProfile: UserProfile,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const logId = randomShortId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      actorId: uid,
      actorEmail: (actorProfile.email || 'unknown@resqai.app').slice(0, 120),
      actorRole: actorProfile.role,
      action: action.slice(0, 120),
      targetType: targetType.slice(0, 60),
      targetId: targetId.slice(0, 128),
      details: details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${logId}`);
  }
}

export async function initializeRegionalInfrastructure(
  centerLat: number,
  centerLon: number,
  actorProfile: UserProfile
): Promise<void> {
  const uid = requireUid();
  try {
    const sampleFacilities = [
      {
        id: 'fac_metro_trauma',
        name: 'Metro Trauma & Emergency Center',
        facilityType: FacilityType.HOSPITAL,
        address: '120 Civic Medical Plaza',
        latitude: centerLat + 0.014,
        longitude: centerLon - 0.011,
        contactNumber: '+1-800-555-0140',
        totalCapacity: 240,
        availableUnits: 42,
        emergencyCapabilities: ['TRAUMA', 'BURN_UNIT', 'ICU', 'TRIAGE'],
        operationalStatus: FacilityStatus.OPEN,
      },
      {
        id: 'fac_st_jude_relief',
        name: 'St. Jude Regional Hospital',
        facilityType: FacilityType.HOSPITAL,
        address: '880 Harbor View Blvd',
        latitude: centerLat - 0.018,
        longitude: centerLon + 0.015,
        contactNumber: '+1-800-555-0188',
        totalCapacity: 160,
        availableUnits: 19,
        emergencyCapabilities: ['SURGERY', 'PEDIATRIC_ER', 'WATERBORNE_CARE'],
        operationalStatus: FacilityStatus.LIMITED,
      },
      {
        id: 'fac_civic_shelter',
        name: 'Northgate Resilience Shelter',
        facilityType: FacilityType.SHELTER,
        address: '450 Northgate Convention Hall',
        latitude: centerLat + 0.008,
        longitude: centerLon + 0.019,
        contactNumber: '+1-800-555-0122',
        totalCapacity: 600,
        availableUnits: 315,
        emergencyCapabilities: ['FOOD_WATER', 'POWER_BACKUP', 'MEDICAL_POST'],
        operationalStatus: FacilityStatus.OPEN,
      },
    ];

    for (const fac of sampleFacilities) {
      const ref = doc(db, 'facilities', fac.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          name: fac.name,
          facilityType: fac.facilityType,
          address: fac.address,
          latitude: fac.latitude,
          longitude: fac.longitude,
          contactNumber: fac.contactNumber,
          totalCapacity: fac.totalCapacity,
          availableUnits: fac.availableUnits,
          emergencyCapabilities: fac.emergencyCapabilities,
          operationalStatus: fac.operationalStatus,
          publicVisible: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const sampleTeams = [
      {
        id: 'team_swiftwater_alpha',
        teamName: 'SwiftWater Alpha Unit',
        leaderUid: uid,
        capabilities: ['FLOOD', 'CYCLONE', 'WATER_RESCUE'],
        memberCount: 8,
        availabilityStatus: TeamAvailability.AVAILABLE,
        latitude: centerLat + 0.006,
        longitude: centerLon - 0.008,
        contactChannel: 'VHF-CH-04',
      },
      {
        id: 'team_usar_bravo',
        teamName: 'USAR Structural Bravo',
        leaderUid: uid,
        capabilities: ['EARTHQUAKE', 'BUILDING_COLLAPSE', 'LANDSLIDE', 'FIRE'],
        memberCount: 12,
        availabilityStatus: TeamAvailability.AVAILABLE,
        latitude: centerLat - 0.01,
        longitude: centerLon - 0.005,
        contactChannel: 'TAC-NET-02',
      },
      {
        id: 'team_hazmat_med',
        teamName: 'Rapid Med & Hazmat Charlie',
        leaderUid: uid,
        capabilities: ['INDUSTRIAL', 'FIRE', 'MEDICAL', 'ALL'],
        memberCount: 6,
        availabilityStatus: TeamAvailability.AVAILABLE,
        latitude: centerLat + 0.012,
        longitude: centerLon + 0.01,
        contactChannel: 'MED-OPS-09',
      },
    ];

    for (const team of sampleTeams) {
      const ref = doc(db, 'rescue_teams', team.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          teamName: team.teamName,
          leaderUid: team.leaderUid,
          capabilities: team.capabilities,
          memberCount: team.memberCount,
          availabilityStatus: team.availabilityStatus,
          latitude: team.latitude,
          longitude: team.longitude,
          contactChannel: team.contactChannel,
          publicVisible: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await recordAuditLog(
      actorProfile,
      'INIT_INFRASTRUCTURE',
      'SYSTEM',
      'regional',
      'Initialized regional hospitals, shelters, and rescue units'
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'facilities/rescue_teams');
  }
}

export function observeHazardReports(
  onData: (hazards: import('../types/domain').HazardReport[]) => void
): () => void {
  const q = query(collection(db, 'hazard_reports'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            reporterId: String(data.reporterId ?? ''),
            reporterName: String(data.reporterName ?? 'Citizen'),
            hazardType: data.hazardType,
            title: String(data.title ?? ''),
            description: String(data.description ?? ''),
            locality: String(data.locality ?? ''),
            latitude: Number(data.latitude ?? 0),
            longitude: Number(data.longitude ?? 0),
            severity: parsePriorityLevel(data.severity),
            verifiedByAuthority: Boolean(data.verifiedByAuthority),
            active: data.active !== false,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => console.warn('Hazard reports listener:', err.message)
  );
}

export async function createHazardReport(params: {
  hazardType: import('../types/domain').HazardType;
  title: string;
  description: string;
  locality: string;
  latitude: number;
  longitude: number;
  severity: PriorityLevel;
  actorProfile: UserProfile;
}): Promise<string> {
  const uid = requireUid();
  const docId = randomShortId('haz');
  const verified =
    params.actorProfile.role === UserRole.AUTHORITY ||
    params.actorProfile.role === UserRole.ADMIN;
  try {
    await setDoc(doc(db, 'hazard_reports', docId), {
      reporterId: uid,
      reporterName: params.actorProfile.displayName.slice(0, 80),
      hazardType: params.hazardType,
      title: params.title.trim().slice(0, 120),
      description: params.description.trim().slice(0, 600),
      locality: params.locality.trim().slice(0, 120),
      latitude: Math.max(-90, Math.min(90, params.latitude)),
      longitude: Math.max(-180, Math.min(180, params.longitude)),
      severity: params.severity,
      verifiedByAuthority: verified,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `hazard_reports/${docId}`);
  }
}

export async function toggleHazardVerification(
  hazardId: string,
  verified: boolean,
  active: boolean,
  actorProfile: UserProfile
): Promise<void> {
  requireUid();
  try {
    await updateDoc(doc(db, 'hazard_reports', hazardId), {
      verifiedByAuthority: verified,
      active,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      actorProfile,
      'VERIFY_HAZARD',
      'HAZARD_REPORT',
      hazardId,
      `verified=${verified}, active=${active}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `hazard_reports/${hazardId}`);
  }
}

export function observeEmergencyBroadcasts(
  onData: (broadcasts: import('../types/domain').EmergencyBroadcast[]) => void
): () => void {
  const q = query(collection(db, 'emergency_broadcasts'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorId: String(data.authorId ?? ''),
            authorName: String(data.authorName ?? 'Command'),
            title: String(data.title ?? ''),
            message: String(data.message ?? ''),
            targetLocality: String(data.targetLocality ?? 'All Districts'),
            severity: (data.severity as 'CRITICAL' | 'WARNING' | 'ADVISORY') || 'ADVISORY',
            language: String(data.language ?? 'English'),
            active: data.active !== false,
            createdAt: data.createdAt ?? null,
          };
        })
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => console.warn('Broadcasts listener:', err.message)
  );
}

export async function publishEmergencyBroadcast(params: {
  title: string;
  message: string;
  targetLocality: string;
  severity: 'CRITICAL' | 'WARNING' | 'ADVISORY';
  language: string;
  actorProfile: UserProfile;
}): Promise<string> {
  const uid = requireUid();
  const docId = randomShortId('bcast');
  try {
    await setDoc(doc(db, 'emergency_broadcasts', docId), {
      authorId: uid,
      authorName: params.actorProfile.displayName.slice(0, 80),
      title: params.title.trim().slice(0, 120),
      message: params.message.trim().slice(0, 1000),
      targetLocality: (params.targetLocality.trim() || 'All Districts').slice(0, 120),
      severity: params.severity,
      language: params.language.slice(0, 30),
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog(
      params.actorProfile,
      'PUBLISH_BROADCAST',
      'EMERGENCY_BROADCAST',
      docId,
      `[${params.severity}] ${params.title} -> ${params.targetLocality}`
    );
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `emergency_broadcasts/${docId}`);
  }
}

export function observeVolunteers(
  onData: (volunteers: import('../types/domain').VolunteerProfile[]) => void
): () => void {
  const q = query(collection(db, 'volunteers'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId ?? d.id),
            displayName: String(data.displayName ?? 'Volunteer'),
            contactPhone: String(data.contactPhone ?? ''),
            locality: String(data.locality ?? ''),
            latitude: Number(data.latitude ?? 0),
            longitude: Number(data.longitude ?? 0),
            skills: Array.isArray(data.skills) ? data.skills : [],
            availability: (data.availability as 'AVAILABLE' | 'BUSY' | 'OFFLINE') || 'AVAILABLE',
            verifiedByAuthority: Boolean(data.verifiedByAuthority),
            assignedTask: data.assignedTask ?? null,
            lastCheckInNote: data.lastCheckInNote ?? null,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => console.warn('Volunteers listener:', err.message)
  );
}

export async function upsertOwnVolunteerProfile(params: {
  displayName: string;
  contactPhone: string;
  locality: string;
  latitude: number;
  longitude: number;
  skills: string[];
  availability: 'AVAILABLE' | 'BUSY' | 'OFFLINE';
  lastCheckInNote?: string;
}): Promise<void> {
  const uid = requireUid();
  const docRef = doc(db, 'volunteers', uid);
  const snap = await getDoc(docRef);
  try {
    if (!snap.exists()) {
      await setDoc(docRef, {
        userId: uid,
        displayName: params.displayName.trim().slice(0, 80),
        contactPhone: params.contactPhone.trim().slice(0, 30),
        locality: params.locality.trim().slice(0, 120),
        latitude: Math.max(-90, Math.min(90, params.latitude)),
        longitude: Math.max(-180, Math.min(180, params.longitude)),
        skills: params.skills.slice(0, 12),
        availability: params.availability,
        verifiedByAuthority: false,
        lastCheckInNote: (params.lastCheckInNote || 'Registered').slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        displayName: params.displayName.trim().slice(0, 80),
        contactPhone: params.contactPhone.trim().slice(0, 30),
        locality: params.locality.trim().slice(0, 120),
        latitude: Math.max(-90, Math.min(90, params.latitude)),
        longitude: Math.max(-180, Math.min(180, params.longitude)),
        skills: params.skills.slice(0, 12),
        availability: params.availability,
        lastCheckInNote: (params.lastCheckInNote || 'Checked in').slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `volunteers/${uid}`);
  }
}

export async function verifyAndAssignVolunteer(params: {
  volunteerId: string;
  verified: boolean;
  assignedTask: string;
  actorProfile: UserProfile;
}): Promise<void> {
  requireUid();
  try {
    await updateDoc(doc(db, 'volunteers', params.volunteerId), {
      verifiedByAuthority: params.verified,
      assignedTask: params.assignedTask.trim().slice(0, 200),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      params.actorProfile,
      'ASSIGN_VOLUNTEER',
      'VOLUNTEER',
      params.volunteerId,
      `verified=${params.verified}, task=${params.assignedTask}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `volunteers/${params.volunteerId}`);
  }
}

export function observeSupplyRequests(
  onData: (requests: import('../types/domain').SupplyRequest[]) => void
): () => void {
  const q = query(collection(db, 'supply_requests'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            requesterId: String(data.requesterId ?? ''),
            requesterName: String(data.requesterName ?? ''),
            requesterRole: parseUserRole(data.requesterRole),
            resourceType: data.resourceType,
            itemName: String(data.itemName ?? ''),
            quantity: Number(data.quantity ?? 1),
            unit: String(data.unit ?? 'units'),
            locality: String(data.locality ?? ''),
            urgency: parsePriorityLevel(data.urgency),
            status: data.status || 'REQUESTED',
            notes: data.notes ?? null,
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        })
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (err) => console.warn('Supply requests listener:', err.message)
  );
}

export async function createSupplyRequest(params: {
  resourceType: import('../types/domain').SupplyResourceType;
  itemName: string;
  quantity: number;
  unit: string;
  locality: string;
  urgency: PriorityLevel;
  notes?: string;
  actorProfile: UserProfile;
}): Promise<string> {
  const uid = requireUid();
  const docId = randomShortId('sup');
  try {
    await setDoc(doc(db, 'supply_requests', docId), {
      requesterId: uid,
      requesterName: params.actorProfile.displayName.slice(0, 80),
      requesterRole: params.actorProfile.role,
      resourceType: params.resourceType,
      itemName: params.itemName.trim().slice(0, 120),
      quantity: Math.max(1, Math.min(100000, Math.round(params.quantity))),
      unit: params.unit.trim().slice(0, 30),
      locality: params.locality.trim().slice(0, 120),
      urgency: params.urgency,
      status: 'REQUESTED',
      notes: (params.notes || '').slice(0, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `supply_requests/${docId}`);
  }
}

export async function updateSupplyRequestStatus(
  requestId: string,
  status: import('../types/domain').SupplyRequestStatus,
  actorProfile: UserProfile
): Promise<void> {
  requireUid();
  try {
    await updateDoc(doc(db, 'supply_requests', requestId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog(
      actorProfile,
      'UPDATE_SUPPLY_REQUEST',
      'SUPPLY_REQUEST',
      requestId,
      `Set status ${status}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supply_requests/${requestId}`);
  }
}

export function observeSafetyContacts(
  uid: string,
  onData: (contacts: import('../types/domain').SafetyContact[]) => void
): () => void {
  const q = query(collection(db, 'users', uid, 'safety_contacts'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ''),
            relation: String(data.relation ?? ''),
            phone: String(data.phone ?? ''),
            email: data.email ?? null,
            createdAt: data.createdAt ?? null,
          };
        })
      );
    },
    (err) => console.warn('Safety contacts listener:', err.message)
  );
}

export async function addSafetyContact(params: {
  name: string;
  relation: string;
  phone: string;
  email?: string;
}): Promise<void> {
  const uid = requireUid();
  const docId = randomShortId('fc');
  try {
    const payload: Record<string, unknown> = {
      name: params.name.trim().slice(0, 80),
      relation: params.relation.trim().slice(0, 40),
      phone: params.phone.trim().slice(0, 30),
      createdAt: serverTimestamp(),
    };
    if (params.email?.trim()) {
      payload.email = params.email.trim().slice(0, 120);
    }
    await setDoc(doc(db, 'users', uid, 'safety_contacts', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/safety_contacts/${docId}`);
  }
}

export async function deleteSafetyContact(contactId: string): Promise<void> {
  const uid = requireUid();
  const { deleteDoc } = await import('firebase/firestore');
  try {
    await deleteDoc(doc(db, 'users', uid, 'safety_contacts', contactId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/safety_contacts/${contactId}`);
  }
}

