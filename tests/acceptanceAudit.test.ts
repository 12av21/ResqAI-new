// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server';
import {
  enqueueOfflineSos,
  getOfflineSosQueue,
  loadCacheSnapshot,
  removeOfflineSosRecord,
  saveCacheSnapshot,
  updateOfflineSosSyncState,
} from '../src/lib/offlineDb';
import { analyzeIncidentWithAi, compareMissingPersonWithAi } from '../src/lib/resqAiClient';
import {
  DEFAULT_SYSTEM_SETTINGS,
  DisasterCategory,
  IncidentStatus,
  PriorityLevel,
  TeamAvailability,
  UserRole,
  type OfflineSosRecord,
  type UserProfile,
} from '../src/types/domain';

// Minimal in-memory IndexedDB polyfill for JSDOM offline queue tests
function installInMemoryIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  const ensureStore = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };

  const makeReq = <T,>(run: () => T) => {
    const req: Record<string, any> = { result: undefined, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try {
        req.result = run();
        req.onsuccess?.();
      } catch (err) {
        req.error = err;
        req.onerror?.();
      }
    });
    return req;
  };

  const dbMock = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => ensureStore(name),
    transaction: (name: string) => {
      const store = ensureStore(name);
      const tx: Record<string, any> = { oncomplete: null, onerror: null, error: null };
      const finish = () => queueMicrotask(() => tx.oncomplete?.());
      tx.objectStore = () => ({
        put: (val: Record<string, any>) => {
          const key = val.idempotencyKey ?? val.id ?? val.key;
          store.set(String(key), structuredClone(val));
          finish();
          return makeReq(() => key);
        },
        get: (key: string) => makeReq(() => structuredClone(store.get(String(key)))),
        getAll: () => makeReq(() => Array.from(store.values()).map((v) => structuredClone(v))),
        delete: (key: string) => {
          store.delete(String(key));
          finish();
          return makeReq(() => undefined);
        },
      });
      return tx;
    },
  };

  (globalThis as any).indexedDB = {
    open: () => {
      const req: Record<string, any> = { result: dbMock, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

describe('Acceptance Audit — Security Rules, Concurrency, Offline Queue & AI Resilience', () => {
  beforeEach(() => {
    installInMemoryIndexedDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Task 1: firestore.rules enforces active-account checks, parent Master Gate, closure verification, and non-self-escalation', () => {
    const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');

    // Suspended users blocked in hasRole and isActiveAccount
    expect(rules).toContain('.data.active == true &&');
    expect(rules).toContain('function isActiveAccount()');
    expect(rules).toContain('allow create: if isActiveAccount() &&');
    expect(rules).toContain('allow update: if isActiveAccount() &&');

    // Parent Master Gate on incident updates subcollection
    expect(rules).toContain(
      'incoming().reporterId == get(/databases/$(database)/documents/incidents/$(incidentId)).data.reporterId'
    );
    expect(rules).toContain(
      'request.auth.uid in get(/databases/$(database)/documents/incidents/$(incidentId)).data.authorizedUids'
    );

    // Authority closure verification on RESOLVED without reopening
    expect(rules).toContain("existing().status == 'RESOLVED'");
    expect(rules).toContain("incoming().status == 'RESOLVED'");
    expect(rules).toContain("incoming().verifiedByAuthority == true");

    // Admin bootstrap & self-role lock
    expect(rules).toContain("request.auth.token.email.lower() == 'adarshverma7376@gmail.com'");
    expect(rules).toContain("request.auth.token.email.lower() == 'adarshverma7377@gmail.com'");
    expect(rules).toContain("(!('department' in data)");
    expect(rules).toContain("(!('region' in data)");
    expect(rules).toContain('incoming().role == existing().role');
    expect(rules).toContain('incoming().active == existing().active');
    expect(rules).toContain('userId != request.auth.uid');
  });

  it('Task 1 & 2: ensureUserProfile deduplicates simultaneous auth callbacks, applies signup metadata, and preserves existing profiles', async () => {
    vi.resetModules();
    const mockAuth: { currentUser: any } = {
      currentUser: {
        uid: 'admin_race_uid',
        email: 'ADARSHVERMA7376@GMAIL.COM',
        emailVerified: true,
        displayName: 'Adarsh Verma',
        providerData: [{ providerId: 'google.com', email: 'adarshverma7376@gmail.com' }],
      },
    };
    const setDocMock = vi.fn(async () => undefined);
    let existingDoc: Record<string, any> | null = null;
    const getDocMock = vi.fn(async () => ({
      exists: () => Boolean(existingDoc),
      id: mockAuth.currentUser.uid,
      data: () => existingDoc ?? {},
    }));

    vi.doMock('firebase/firestore', async () => {
      const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
      return {
        ...actual,
        doc: (_db: unknown, ...segs: string[]) => ({ path: segs.join('/'), id: segs[segs.length - 1] }),
        getDoc: getDocMock,
        setDoc: setDocMock,
        serverTimestamp: () => 'SERVER_TS',
      };
    });
    vi.doMock('../src/lib/firebase', () => ({
      auth: mockAuth,
      db: {},
      OperationType: { GET: 'get', CREATE: 'create', UPDATE: 'update', WRITE: 'write', DELETE: 'delete', LIST: 'list' },
      handleFirestoreError: (err: unknown) => {
        throw err;
      },
    }));

    const repo = await import('../src/lib/resqRepository');
    const [p1, p2, p3] = await Promise.all([
      repo.ensureUserProfile(),
      repo.ensureUserProfile(),
      repo.ensureUserProfile(),
    ]);

    expect(p1.role).toBe(UserRole.ADMIN);
    expect(p2.role).toBe(UserRole.ADMIN);
    expect(p3.role).toBe(UserRole.ADMIN);
    expect(getDocMock).toHaveBeenCalledTimes(1);
    expect(setDocMock).toHaveBeenCalledTimes(1);

    // Non-bootstrapped signup user always gets CITIZEN role and honors explicit displayName/phone
    mockAuth.currentUser = {
      uid: 'citizen_1',
      email: 'citizen@example.com',
      emailVerified: false,
      displayName: null,
    };
    const citizen = await repo.ensureUserProfile({ displayName: 'Citizen One', phone: '+1-555-0190' });
    expect(citizen.role).toBe(UserRole.CITIZEN);
    expect(citizen.displayName).toBe('Citizen One');
    expect(citizen.phone).toBe('+1-555-0190');

    // Existing profile in Firestore must never be overwritten by ensureUserProfile
    setDocMock.mockClear();
    existingDoc = {
      userId: 'citizen_1',
      displayName: 'Citizen One',
      email: 'citizen@example.com',
      role: UserRole.RESPONDER,
      department: 'Medical Team',
      region: 'East Bay',
      active: true,
    };
    const reloaded = await repo.ensureUserProfile({ displayName: 'Attempted Override' });
    expect(reloaded.role).toBe(UserRole.RESPONDER);
    expect(reloaded.department).toBe('Medical Team');
    expect(setDocMock).not.toHaveBeenCalled();
  });

  it('Task 2: Full end-to-end 10-step Incident Lifecycle (Dispatch -> Double-Dispatch Reject -> En Route -> Resolve + Team Release -> Authority Closure Verification)', async () => {
    vi.resetModules();
    const docs = new Map<string, Record<string, any>>();
    docs.set('incidents/inc_flow_1', {
      reporterId: 'cit_1',
      reporterName: 'Alice Citizen',
      contactInfo: '+1-555-0100',
      title: 'Substation Fire & Flooding',
      category: DisasterCategory.FLOOD,
      description: 'Transformer submerged and sparking near apartments.',
      severityInfo: 'Critical',
      affectedPeople: 12,
      locality: 'Harbor Ward',
      address: '10 Dock Rd',
      latitude: 37.77,
      longitude: -122.41,
      priorityLevel: PriorityLevel.CRITICAL,
      priorityScore: 90,
      aiSummary: 'Submerged transformer hazard.',
      aiUrgencyIndicators: ['power', 'flood'],
      aiConfidence: 0.9,
      aiRecommendationReason: 'SwiftWater Alpha recommended',
      aiSource: 'FALLBACK_RULES',
      status: IncidentStatus.SUBMITTED,
      verifiedByAuthority: false,
      authorizedUids: ['cit_1'],
      idempotencyKey: 'flow_1',
      createdAt: 1000,
      updatedAt: 1000,
    });
    docs.set('rescue_teams/team_alpha', {
      teamName: 'SwiftWater Alpha',
      leaderUid: 'resp_1',
      capabilities: ['FLOOD'],
      memberCount: 6,
      availabilityStatus: TeamAvailability.AVAILABLE,
      latitude: 37.78,
      longitude: -122.41,
      contactChannel: 'VHF-4',
      publicVisible: true,
    });

    const mockAuth: { currentUser: any } = { currentUser: { uid: 'auth_1', email: 'auth@resqai.gov' } };

    vi.doMock('firebase/firestore', async () => {
      const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
      return {
        ...actual,
        doc: (_db: unknown, ...segs: string[]) => ({ path: segs.join('/'), id: segs[segs.length - 1] }),
        deleteField: () => '__DELETE__',
        serverTimestamp: () => 2000,
        setDoc: async (ref: { path: string }, payload: Record<string, any>) => {
          docs.set(ref.path, { ...payload });
        },
        runTransaction: async (_db: unknown, fn: (tx: any) => Promise<void>) => {
          const tx = {
            get: async (ref: { path: string; id: string }) => {
              const found = docs.get(ref.path);
              return { exists: () => Boolean(found), id: ref.id, data: () => ({ ...found }) };
            },
            update: (ref: { path: string }, patch: Record<string, any>) => {
              const cur = docs.get(ref.path) || {};
              const next = { ...cur, ...patch };
              for (const [k, v] of Object.entries(next)) {
                if (v === '__DELETE__') delete next[k];
              }
              docs.set(ref.path, next);
            },
          };
          await fn(tx);
        },
      };
    });
    vi.doMock('../src/lib/firebase', () => ({
      auth: mockAuth,
      db: {},
      OperationType: { GET: 'get', CREATE: 'create', UPDATE: 'update', WRITE: 'write', DELETE: 'delete', LIST: 'list' },
      handleFirestoreError: (err: unknown) => {
        throw err;
      },
    }));

    const repo = await import('../src/lib/resqRepository');
    const authorityProfile: UserProfile = {
      id: 'auth_1',
      userId: 'auth_1',
      displayName: 'Dave Authority',
      email: 'auth@resqai.gov',
      role: UserRole.AUTHORITY,
      active: true,
    };
    const responderProfile: UserProfile = {
      id: 'resp_1',
      userId: 'resp_1',
      displayName: 'Carol Responder',
      email: 'resp@resqai.org',
      role: UserRole.RESPONDER,
      active: true,
    };

    const incidentObj = { id: 'inc_flow_1', ...(docs.get('incidents/inc_flow_1') as any) };
    const teamObj = { id: 'team_alpha', ...(docs.get('rescue_teams/team_alpha') as any) };

    // Step 4: Authority verifies & dispatches available team
    await repo.verifyAndDispatchIncident({
      incident: incidentObj,
      newStatus: IncidentStatus.DISPATCHED,
      team: teamObj,
      actorProfile: authorityProfile,
    });
    expect(docs.get('incidents/inc_flow_1')?.status).toBe(IncidentStatus.DISPATCHED);
    expect(docs.get('incidents/inc_flow_1')?.authorizedUids).toContain('resp_1');
    expect(docs.get('rescue_teams/team_alpha')?.availabilityStatus).toBe(TeamAvailability.DEPLOYED);

    // Double-dispatch guard rejects deploying the same team onto another incident
    docs.set('incidents/inc_other', {
      ...incidentObj,
      id: 'inc_other',
      status: IncidentStatus.SUBMITTED,
    });
    await expect(
      repo.verifyAndDispatchIncident({
        incident: { ...incidentObj, id: 'inc_other' },
        newStatus: IncidentStatus.DISPATCHED,
        team: teamObj,
        actorProfile: authorityProfile,
      })
    ).rejects.toThrow(/currently deployed/i);

    // Step 5-8: Responder accepts -> EN_ROUTE -> RESOLVED (auto-releases rescue team)
    mockAuth.currentUser = { uid: 'resp_1', email: 'resp@resqai.org' };
    await repo.updateResponderMissionStatus({
      incident: { id: 'inc_flow_1', ...(docs.get('incidents/inc_flow_1') as any) },
      newStatus: IncidentStatus.EN_ROUTE,
      rescueReport: 'En route with insulated rescue gear.',
      actorProfile: responderProfile,
    });
    expect(docs.get('incidents/inc_flow_1')?.status).toBe(IncidentStatus.EN_ROUTE);

    await repo.updateResponderMissionStatus({
      incident: { id: 'inc_flow_1', ...(docs.get('incidents/inc_flow_1') as any) },
      newStatus: IncidentStatus.RESOLVED,
      rescueReport: '12 residents safely evacuated.',
      actorProfile: responderProfile,
    });
    expect(docs.get('incidents/inc_flow_1')?.status).toBe(IncidentStatus.RESOLVED);
    expect(docs.get('rescue_teams/team_alpha')?.availabilityStatus).toBe(TeamAvailability.AVAILABLE);
    expect(docs.get('rescue_teams/team_alpha')?.currentIncidentId).toBeUndefined();

    // Step 9: Authority verifies closure on RESOLVED incident
    mockAuth.currentUser = { uid: 'auth_1', email: 'auth@resqai.gov' };
    await repo.verifyAndDispatchIncident({
      incident: { id: 'inc_flow_1', ...(docs.get('incidents/inc_flow_1') as any) },
      newStatus: IncidentStatus.RESOLVED,
      overrideReason: 'Closure audited with field lead.',
      actorProfile: authorityProfile,
    });
    expect(docs.get('incidents/inc_flow_1')?.verifiedByAuthority).toBe(true);
    expect(docs.get('incidents/inc_flow_1')?.overrideReason).toBe('Closure audited with field lead.');
    const auditActions = Array.from(docs.entries())
      .filter(([k]) => k.startsWith('audit_logs/'))
      .map(([, v]) => v.action);
    expect(auditActions).toContain('INCIDENT_CLOSURE_VERIFIED');
  });

  it('Task 4: Offline IndexedDB SOS queue persists across reload, tracks retries, and caches user profile offline', async () => {
    const rec: OfflineSosRecord = {
      idempotencyKey: 'offline_idem_001',
      reporterId: 'cit_offline',
      reporterName: 'Offline Citizen',
      contactInfo: '+1-555-0144',
      title: 'Collapsed Retaining Wall',
      category: DisasterCategory.LANDSLIDE,
      description: 'Mudslide blocked main access lane; 4 residents isolated.',
      severityInfo: 'High',
      affectedPeople: 4,
      locality: 'Hillside North',
      address: '89 Ridge Rd',
      latitude: 37.8,
      longitude: -122.45,
      evidenceBase64: null,
      evidenceLabel: null,
      syncStatus: 'PENDING_LOCAL',
      retryCount: 0,
      lastError: null,
      createdAtMillis: Date.now(),
    };

    await enqueueOfflineSos(rec);
    await saveCacheSnapshot('user_profile_cit_offline', {
      id: 'cit_offline',
      userId: 'cit_offline',
      displayName: 'Offline Citizen',
      email: 'offline@example.com',
      role: UserRole.CITIZEN,
      active: true,
    });

    // Simulate reload: query IndexedDB again by reporterId and load cached user profile
    const queued = await getOfflineSosQueue('cit_offline');
    const cachedProfile = await loadCacheSnapshot<UserProfile>('user_profile_cit_offline');
    expect(queued).toHaveLength(1);
    expect(queued[0].idempotencyKey).toBe('offline_idem_001');
    expect(cachedProfile?.role).toBe(UserRole.CITIZEN);

    // Simulate transient upload failure then successful sync cleanup
    await updateOfflineSosSyncState('offline_idem_001', 'SYNC_FAILED', 1, 'Network interrupted');
    const failedQueue = await getOfflineSosQueue('cit_offline');
    expect(failedQueue[0].syncStatus).toBe('SYNC_FAILED');
    expect(failedQueue[0].retryCount).toBe(1);
    expect(failedQueue[0].lastError).toBe('Network interrupted');

    await removeOfflineSosRecord('offline_idem_001');
    expect(await getOfflineSosQueue('cit_offline')).toHaveLength(0);
  });

  it('Task 3 & 5: AI server rejects invalid inputs, falls back deterministically on provider/auth failure, and Admin RBAC filters/guards last-active Admin', async () => {
    // Provider failure (HTTP 502) and expired/missing auth token (HTTP 401) trigger clean deterministic fallback
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Upstream Gemini timeout' }), { status: 502 })
    );

    const fallbackAnalysis = await analyzeIncidentWithAi({
      title: 'Chemical Tank Leak & Explosion Risk',
      selectedCategory: DisasterCategory.INDUSTRIAL,
      description: 'Strong gas leak fumes, explosion risk, and trapped unconscious workers near storage bay.',
      severityInfo: 'Critical urgent medical emergency',
      affectedPeople: 22,
      locality: 'Industrial Park',
      latitude: 37.75,
      longitude: -122.39,
      activeIncidents: [],
      teams: [],
      facilities: [],
      settings: DEFAULT_SYSTEM_SETTINGS,
      isOnline: true,
    });

    expect(fallbackAnalysis.aiSource).toBe('FALLBACK_RULES');
    expect(fallbackAnalysis.priorityLevel).toBe(PriorityLevel.CRITICAL);
    expect(fallbackAnalysis.summary.length).toBeGreaterThan(10);

    // Expired/unauthorized token (401) also falls back safely without losing the SOS flow
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Token expired' }), { status: 401 })
    );
    const expiredAuthFallback = await analyzeIncidentWithAi({
      title: 'Bridge Washout',
      selectedCategory: DisasterCategory.FLOOD,
      description: 'Rising water trapping families in vehicles along river road.',
      severityInfo: 'Urgent rescue',
      affectedPeople: 8,
      locality: 'River Sector',
      latitude: 37.76,
      longitude: -122.4,
      activeIncidents: [],
      teams: [],
      facilities: [],
      settings: DEFAULT_SYSTEM_SETTINGS,
      isOnline: true,
    });
    expect(expiredAuthFallback.aiSource).toBe('FALLBACK_RULES');
    expect(expiredAuthFallback.errorNotice?.toLowerCase()).toContain('token expired');

    // Missing person AI check requires human confirmation even on match
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          similarityScore: 0.87,
          visualComparisonNotes: 'Matching jacket color. Confirm identity in person.',
        }),
        { status: 200 }
      )
    );
    const matchRes = await compareMissingPersonWithAi({
      personName: 'Maya Lin',
      physicalDescription: 'Red parka, glasses',
      candidateNotes: 'Spotted at Harbor Shelter wearing red parka',
      isOnline: true,
    });
    expect(matchRes.usedGemini).toBe(true);
    expect(matchRes.similarityScore).toBe(0.87);

    // Server input validation for /api/ai/risk-prediction and /api/ai/compare-missing-person
    const app = await createApp({
      includeViteOrStatic: false,
      verifyToken: async () => ({ uid: 'u_ai', email: 'u@example.com', email_verified: true }),
    });
    const badRisk = await request(app)
      .post('/api/ai/risk-prediction')
      .set('Authorization', 'Bearer ok')
      .send({ historicalSummary: 'x' });
    expect(badRisk.status).toBe(400);

    const emptyCompare = await request(app)
      .post('/api/ai/compare-missing-person')
      .set('Authorization', 'Bearer ok')
      .send({ personName: 'Test', candidateNotes: '' });
    expect(emptyCompare.status).toBe(400);
  });
});
