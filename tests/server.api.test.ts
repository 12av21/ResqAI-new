// @vitest-environment node
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, resolveAdminCredentials, verifyFirebaseIdToken } from '../server';

describe('ResQAI Express Backend API & Security', () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;

  afterEach(() => {
    if (prevGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevGeminiKey;
    }
  });

  it('GET /api/health returns 200 and enforces security headers', async () => {
    const app = await createApp({ includeViteOrStatic: false });
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.geminiConfigured).toBe('boolean');
    expect(typeof res.body.adminProvisioningEnabled).toBe('boolean');
    expect(typeof res.body.databaseId).toBe('string');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

    const notFoundApi = await request(app).get('/api/unknown-route');
    expect(notFoundApi.status).toBe(404);
    expect(notFoundApi.body.error).toBe('API endpoint not found');
  });

  it('POST /api/contact validates fields and creates reference ID', async () => {
    const app = await createApp({ includeViteOrStatic: false });

    const invalid = await request(app).post('/api/contact').send({
      name: 'A',
      email: 'not-an-email',
      message: 'short',
    });
    expect(invalid.status).toBe(400);

    const valid = await request(app).post('/api/contact').send({
      name: 'District Coordinator',
      email: 'coord@example.org',
      organization: 'Regional EOC',
      topic: 'Deployment',
      message: 'Requesting coordination review for flood preparedness drills.',
    });
    expect(valid.status).toBe(201);
    expect(valid.body.ok).toBe(true);
    expect(valid.body.referenceId).toMatch(/^inq_/);
  });

  it('rejects unauthenticated requests to all /api/ai/* endpoints with 401', async () => {
    const app = await createApp({ includeViteOrStatic: false });

    const endpoints = [
      '/api/ai/analyze-incident',
      '/api/ai/risk-prediction',
      '/api/ai/assistant',
      '/api/ai/compare-missing-person',
      '/api/ai/guidance',
    ];

    for (const ep of endpoints) {
      const res = await request(app).post(ep).send({});
      expect(res.status).toBe(401);
    }
  });

  it('rejects malformed or invalid Bearer tokens via verifyFirebaseIdToken', async () => {
    const app = await createApp({
      includeViteOrStatic: false,
      verifyToken: verifyFirebaseIdToken,
    });

    const res = await request(app)
      .post('/api/ai/analyze-incident')
      .set('Authorization', 'Bearer not.a.valid.jwt')
      .send({ title: 'Flood', description: 'Water rising fast' });

    expect(res.status).toBe(401);
  });

  it('validates incident payload bounds (title, coordinates, base64 size) for authenticated users', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await createApp({
      includeViteOrStatic: false,
      verifyToken: async () => ({ uid: 'uid_test_1', email: 'citizen@example.com', email_verified: true }),
    });

    const badTitle = await request(app)
      .post('/api/ai/analyze-incident')
      .set('Authorization', 'Bearer mock-valid-token')
      .send({ title: 'X', description: 'Too short' });
    expect(badTitle.status).toBe(400);

    const badLat = await request(app)
      .post('/api/ai/analyze-incident')
      .set('Authorization', 'Bearer mock-valid-token')
      .send({
        title: 'Flooded Crossing',
        description: 'Water is rising near the bridge abutment.',
        latitude: 120,
        longitude: 77,
      });
    expect(badLat.status).toBe(400);

    const oversizedImg = await request(app)
      .post('/api/ai/analyze-incident')
      .set('Authorization', 'Bearer mock-valid-token')
      .send({
        title: 'Flooded Crossing',
        description: 'Water is rising near the bridge abutment.',
        latitude: 28.6,
        longitude: 77.2,
        evidenceBase64: 'A'.repeat(460_000),
      });
    expect(oversizedImg.status).toBe(400);
  });

  it('returns 503 GEMINI_NOT_CONFIGURED when GEMINI_API_KEY is absent', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await createApp({
      includeViteOrStatic: false,
      verifyToken: async () => ({ uid: 'uid_test_2', email: 'citizen@example.com', email_verified: true }),
    });

    const res = await request(app)
      .post('/api/ai/analyze-incident')
      .set('Authorization', 'Bearer mock-valid-token')
      .send({
        title: 'Flooded Basement',
        description: 'Three residents stranded on second floor with rising water.',
        latitude: 28.61,
        longitude: 77.21,
      });

    expect(res.status).toBe(503);
    expect(res.body.code).toBe('GEMINI_NOT_CONFIGURED');
  });

  it('enforces per-user rate limits with HTTP 429', async () => {
    delete process.env.GEMINI_API_KEY;
    const app = await createApp({
      includeViteOrStatic: false,
      rateLimitOverride: 2,
      verifyToken: async () => ({ uid: 'uid_rate_user', email: 'rate@example.com', email_verified: true }),
    });

    const payload = { question: 'What should I do during an earthquake?', language: 'English' };
    const r1 = await request(app)
      .post('/api/ai/assistant')
      .set('Authorization', 'Bearer t')
      .send(payload);
    const r2 = await request(app)
      .post('/api/ai/assistant')
      .set('Authorization', 'Bearer t')
      .send(payload);
    const r3 = await request(app)
      .post('/api/ai/assistant')
      .set('Authorization', 'Bearer t')
      .send(payload);

    expect(r1.status).toBe(503);
    expect(r2.status).toBe(503);
    expect(r3.status).toBe(429);
  });

  it('POST /api/admin/users enforces authentication, server-side Admin RBAC, and suspended-account blocking', async () => {
    const appNoToken = await createApp({ includeViteOrStatic: false });
    const unauthRes = await request(appNoToken).post('/api/admin/users').send({});
    expect(unauthRes.status).toBe(401);

    const roleMap = new Map([
      ['uid_citizen', { role: 'CITIZEN', active: true }],
      ['uid_responder', { role: 'RESPONDER', active: true }],
      ['uid_authority', { role: 'AUTHORITY', active: true }],
      ['uid_suspended_admin', { role: 'ADMIN', active: false }],
    ]);

    for (const [uid] of roleMap.entries()) {
      const app = await createApp({
        includeViteOrStatic: false,
        verifyToken: async () => ({ uid, email: `${uid}@example.com`, email_verified: true }),
        getUserProfileForAuth: async (lookupUid) => roleMap.get(lookupUid) ?? null,
        adminCreateUserHandler: async () => {
          throw new Error('Should not be invoked for unauthorized caller');
        },
      });

      const res = await request(app)
        .post('/api/admin/users')
        .set('Authorization', 'Bearer token')
        .send({
          displayName: 'Test Responder',
          email: 'newresp@example.com',
          role: 'RESPONDER',
          department: 'SwiftWater',
          region: 'District 1',
        });

      expect(res.status).toBe(403);
    }
  });

  it('POST /api/admin/users validates Responder/Authority department/region, rejects duplicates, and provisions accounts without leaking passwords', async () => {
    const createdRecords: any[] = [];
    const seenEmails = new Set<string>(['existing@example.com']);

    const app = await createApp({
      includeViteOrStatic: false,
      verifyToken: async () => ({
        uid: 'uid_admin_1',
        email: 'adarshverma7377@gmail.com',
        email_verified: true,
      }),
      getUserProfileForAuth: async () => ({ role: 'ADMIN', active: true }),
      adminCreateUserHandler: async (params) => {
        if (seenEmails.has(params.email)) {
          const err = new Error('An account with this email already exists.') as Error & { status?: number };
          err.status = 409;
          throw err;
        }
        seenEmails.add(params.email);
        const rec = {
          user: {
            id: `uid_${createdRecords.length + 1}`,
            userId: `uid_${createdRecords.length + 1}`,
            displayName: params.displayName,
            email: params.email,
            phone: params.phone ?? null,
            role: params.role,
            department: params.department ?? null,
            region: params.region ?? null,
            active: true,
          },
          ...(params.password ? {} : { passwordSetupLink: 'https://example.test/reset?oobCode=abc' }),
        };
        createdRecords.push(rec);
        return rec;
      },
    });

    // Missing department/region for Responder -> 400
    const missingDept = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Alex Field',
        email: 'alex.field@resqai.org',
        role: 'RESPONDER',
      });
    expect(missingDept.status).toBe(400);

    // Reject ADMIN creation through /api/admin/users
    const adminAttempt = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Rogue Admin',
        email: 'rogue@resqai.org',
        role: 'ADMIN',
      });
    expect(adminAttempt.status).toBe(400);

    // Duplicate email -> 409
    const dupRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Duplicate User',
        email: 'existing@example.com',
        role: 'CITIZEN',
      });
    expect(dupRes.status).toBe(409);

    // Valid Responder creation with invite link
    const respCreate = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Jordan Swift',
        email: 'jordan.swift@resqai.org',
        role: 'RESPONDER',
        department: 'SwiftWater Rescue',
        region: 'North Harbor',
        phone: '+1-555-0191',
      });
    expect(respCreate.status).toBe(201);
    expect(respCreate.body.user.role).toBe('RESPONDER');
    expect(respCreate.body.user.department).toBe('SwiftWater Rescue');
    expect(respCreate.body.user.region).toBe('North Harbor');
    expect(respCreate.body.passwordSetupLink).toContain('oobCode=');

    // Valid Authority creation with temporary password (never returned in response)
    const authCreate = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Elena Vance',
        email: 'elena.vance@resqai.gov',
        role: 'AUTHORITY',
        department: 'District Emergency Ops',
        region: 'Sector 4',
        password: 'StrongTempPass!2026',
      });
    expect(authCreate.status).toBe(201);
    expect(authCreate.body.user.role).toBe('AUTHORITY');
    expect(authCreate.body.user.password).toBeUndefined();
    expect(JSON.stringify(authCreate.body)).not.toContain('StrongTempPass!2026');

    // Valid Citizen creation
    const citCreate = await request(app)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Sam Citizen',
        email: 'sam.citizen@example.com',
        role: 'CITIZEN',
      });
    expect(citCreate.status).toBe(201);
    expect(citCreate.body.user.role).toBe('CITIZEN');
  });

  it('disables Admin SDK provisioning until valid matching-project credentials are configured', async () => {
    expect(resolveAdminCredentials({}, 'gen-lang-client-0158654713').enabled).toBe(false);

    const mismatched = resolveAdminCredentials(
      {
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
          project_id: 'gen-lang-client-0529159159',
          client_email: 'svc@gen-lang-client-0529159159.iam.gserviceaccount.com',
          private_key: '-----BEGIN PRIVATE KEY-----\nTEST_PLACEHOLDER\n-----END PRIVATE KEY-----\n',
        }),
      },
      'gen-lang-client-0158654713'
    );
    expect(mismatched.enabled).toBe(false);
    expect(mismatched.reason).toContain('does not match');

    const matchingJson = resolveAdminCredentials(
      {
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
          project_id: 'gen-lang-client-0158654713',
          client_email: 'svc@gen-lang-client-0158654713.iam.gserviceaccount.com',
          private_key: '-----BEGIN PRIVATE KEY-----\\nTEST_PLACEHOLDER\\n-----END PRIVATE KEY-----\\n',
        }),
      },
      'gen-lang-client-0158654713'
    );
    expect(matchingJson.enabled).toBe(true);
    expect(matchingJson.serviceAccount?.privateKey).toContain('\nTEST_PLACEHOLDER\n');

    const matchingEnvPair = resolveAdminCredentials(
      {
        FIREBASE_CLIENT_EMAIL: 'svc@gen-lang-client-0158654713.iam.gserviceaccount.com',
        FIREBASE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nTEST_PLACEHOLDER\\n-----END PRIVATE KEY-----\\n',
      },
      'gen-lang-client-0158654713'
    );
    expect(matchingEnvPair.enabled).toBe(true);

    const appDisabled = await createApp({
      includeViteOrStatic: false,
      adminProvisioningEnabled: false,
      verifyToken: async () => ({
        uid: 'uid_admin_1',
        email: 'adarshverma7376@gmail.com',
        email_verified: true,
      }),
    });
    const disabledRes = await request(appDisabled)
      .post('/api/admin/users')
      .set('Authorization', 'Bearer admin-token')
      .send({
        displayName: 'Test Responder',
        email: 'resp@resqai.org',
        role: 'RESPONDER',
        department: 'SwiftWater',
        region: 'North',
      });
    expect(disabledRes.status).toBe(503);
    expect(disabledRes.body.code).toBe('FIREBASE_ADMIN_NOT_CONFIGURED');
  });

  it('enforces restricted CORS policy on /api/* without wildcard origin', async () => {
    const app = await createApp({
      includeViteOrStatic: false,
      allowedOrigins: ['https://resqai-web.onrender.com'],
    });

    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://resqai-web.onrender.com');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://resqai-web.onrender.com');
    expect(allowed.headers['access-control-allow-origin']).not.toBe('*');

    const preflight = await request(app)
      .options('/api/admin/users')
      .set('Origin', 'https://resqai-web.onrender.com');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('https://resqai-web.onrender.com');

    const blocked = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example');
    expect(blocked.status).toBe(403);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
