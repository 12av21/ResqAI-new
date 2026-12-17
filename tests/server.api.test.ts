// @vitest-environment node
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, verifyFirebaseIdToken } from '../server';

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
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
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
});
