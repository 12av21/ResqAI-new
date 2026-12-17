import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Request, Response, NextFunction, Express } from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))
  : { projectId: '' };

const FIREBASE_PROJECT_ID: string = firebaseConfig.projectId || '';
const PORT = Number(process.env.PORT || 3000);
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const MAX_BASE64_LENGTH = 450_000;

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys: HTTP ${resp.status}`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + maxAgeMs };
  return certs;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported JWT algorithm or missing kid');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (FIREBASE_PROJECT_ID) {
    if (payload.aud !== FIREBASE_PROJECT_ID) {
      throw new Error('Token audience mismatch');
    }
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
      throw new Error('Token issuer mismatch');
    }
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing subject');
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing key');
  }
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(sigB64, 'base64url');
  if (!verifier.verify(cert, sigBuf)) {
    throw new Error('Invalid token signature');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    email_verified: payload.email_verified,
  };
}

interface AuthedRequest extends Request {
  user?: VerifiedFirebaseUser;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isTransientAiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (msg.includes('400') || msg.includes('401') || msg.includes('403') || msg.includes('api_key_invalid')) {
    return false;
  }
  return (
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('timeout') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit')
  );
}

async function runWithModelFallback<T>(
  ai: GoogleGenAI,
  fn: (model: string, thinkingLevel: 'low' | 'minimal') => Promise<T>
): Promise<T> {
  try {
    return await fn(PRIMARY_MODEL, 'low');
  } catch (err) {
    if (!isTransientAiError(err)) {
      throw err;
    }
    return await fn(FALLBACK_MODEL, 'minimal');
  }
}

const incidentResponseSchema = {
  type: 'object',
  properties: {
    category: {
      type: 'string',
      description:
        'One of FLOOD, EARTHQUAKE, LANDSLIDE, CYCLONE, FIRE, BUILDING_COLLAPSE, INDUSTRIAL, OTHER',
    },
    priorityScore: {
      type: 'integer',
      description: 'Priority score from 0 to 100 based on life risk, affected count, and urgency',
    },
    summary: {
      type: 'string',
      description: 'Concise 1-2 sentence operational incident summary',
    },
    priorityRationale: {
      type: 'string',
      description: 'Clear 1-sentence explanation of why this priority score was assigned',
    },
    missingInfoWarnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'List of critical missing details (e.g., exact floor, injuries, access road blocked)',
    },
    urgencyIndicators: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 5 short urgency indicators extracted from the incident',
    },
    confidence: {
      type: 'number',
      description: 'Confidence score from 0.0 to 1.0',
    },
    recommendationReason: {
      type: 'string',
      description: 'Brief explanation of recommended rescue team, hospital, and shelter',
    },
    duplicateIndex: {
      type: 'integer',
      description: 'Zero-based index of the most likely duplicate active incident, or -1 if none',
    },
    duplicateNote: {
      type: 'string',
      description: 'Explanation if a possible duplicate exists, otherwise empty string',
    },
  },
  required: [
    'category',
    'priorityScore',
    'summary',
    'priorityRationale',
    'missingInfoWarnings',
    'urgencyIndicators',
    'confidence',
    'recommendationReason',
    'duplicateIndex',
    'duplicateNote',
  ],
};

const riskPredictionSchema = {
  type: 'object',
  properties: {
    disclaimer: {
      type: 'string',
      description: 'Explicit statement that this is an AI-generated risk estimate and not an official meteorological forecast',
    },
    zones: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          locality: { type: 'string' },
          hazardType: { type: 'string' },
          riskLevel: { type: 'string' },
          rationale: { type: 'string' },
          earlyWarningAction: { type: 'string' },
        },
        required: ['locality', 'hazardType', 'riskLevel', 'rationale', 'earlyWarningAction'],
      },
    },
  },
  required: ['disclaimer', 'zones'],
};

const faceMatchSchema = {
  type: 'object',
  properties: {
    similarityScore: {
      type: 'number',
      description: 'Estimated visual and descriptive similarity from 0.0 to 1.0',
    },
    visualComparisonNotes: {
      type: 'string',
      description:
        'Objective visual and descriptor observations noting that human authority verification is mandatory',
    },
  },
  required: ['similarityScore', 'visualComparisonNotes'],
};

export interface CreateAppOptions {
  verifyToken?: (token: string) => Promise<VerifiedFirebaseUser>;
  includeViteOrStatic?: boolean;
  rateLimitOverride?: number;
}

export async function createApp(options: CreateAppOptions = {}): Promise<Express> {
  const verifyToken = options.verifyToken ?? verifyFirebaseIdToken;
  const includeViteOrStatic = options.includeViteOrStatic ?? true;
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
    next();
  });

  app.use(express.json({ limit: '4mb' }));

  const rateBucket = new Map<string, { count: number; resetAt: number }>();

  function rateLimit(maxRequests: number, windowMs: number) {
    const effectiveMax = options.rateLimitOverride ?? maxRequests;
    return (req: AuthedRequest, res: Response, next: NextFunction) => {
      const key = `${req.path}:${req.user?.uid || req.ip || 'anon'}`;
      const now = Date.now();
      const entry = rateBucket.get(key);
      if (!entry || entry.resetAt <= now) {
        rateBucket.set(key, { count: 1, resetAt: now + windowMs });
        next();
        return;
      }
      if (entry.count >= effectiveMax) {
        res.status(429).json({ error: 'Rate limit exceeded. Please wait briefly before retrying.' });
        return;
      }
      entry.count += 1;
      next();
    };
  }

  async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const token = authHeader.slice(7).trim();
    try {
      req.user = await verifyToken(token);
      next();
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid authentication token',
      });
    }
  }

  const contactSubmissions: Array<{
    id: string;
    name: string;
    email: string;
    organization: string;
    topic: string;
    message: string;
    createdAt: string;
  }> = [];

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      projectId: FIREBASE_PROJECT_ID,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/contact', rateLimit(15, 60_000), (req, res) => {
    const { name, email, organization, topic, message } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      name.trim().length > 120 ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      email.trim().length > 160 ||
      typeof message !== 'string' ||
      message.trim().length < 10
    ) {
      res.status(400).json({ error: 'Please provide a valid name, email, and message (at least 10 characters).' });
      return;
    }
    const id = `inq_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    contactSubmissions.push({
      id,
      name: name.trim().slice(0, 100),
      email: email.trim().slice(0, 120),
      organization: typeof organization === 'string' ? organization.trim().slice(0, 120) : '',
      topic: typeof topic === 'string' ? topic.trim().slice(0, 80) : 'General Inquiry',
      message: message.trim().slice(0, 2000),
      createdAt: new Date().toISOString(),
    });
    if (contactSubmissions.length > 200) {
      contactSubmissions.shift();
    }
    res.status(201).json({
      ok: true,
      referenceId: id,
      id,
      status: 'received',
      message: 'Your inquiry has been logged for the ResQAI operations team.',
    });
  });

  app.post(
    '/api/ai/analyze-incident',
    requireAuth,
    rateLimit(30, 60_000),
    async (req: AuthedRequest, res) => {
      const {
        title,
        selectedCategory,
        description,
        severityInfo,
        affectedPeople,
        locality,
        latitude,
        longitude,
        evidenceBase64,
        thresholds,
        candidatesText,
        resourcesText,
        language,
      } = req.body ?? {};

      if (
        typeof title !== 'string' ||
        title.trim().length < 2 ||
        title.trim().length > 200 ||
        typeof description !== 'string' ||
        description.trim().length < 5 ||
        description.trim().length > 4000
      ) {
        res.status(400).json({ error: 'Missing or invalid required incident fields' });
        return;
      }

      if (
        latitude !== undefined &&
        (typeof latitude !== 'number' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90)
      ) {
        res.status(400).json({ error: 'Invalid latitude coordinate' });
        return;
      }

      if (
        longitude !== undefined &&
        (typeof longitude !== 'number' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180)
      ) {
        res.status(400).json({ error: 'Invalid longitude coordinate' });
        return;
      }

      if (typeof evidenceBase64 === 'string' && evidenceBase64.length > MAX_BASE64_LENGTH) {
        res.status(400).json({ error: 'Evidence image payload exceeds maximum allowed size.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const promptText = [
        'You are ResQAI emergency triage intelligence. Analyze this SOS incident and return strict JSON.',
        `Title: ${title.trim()}`,
        `Reporter Category: ${String(selectedCategory || 'OTHER').slice(0, 40)}`,
        `Reporter Language Hint: ${typeof language === 'string' ? language.slice(0, 40) : 'English'}`,
        `Description: ${description.trim()}`,
        `Severity Info: ${String(severityInfo || 'Standard').slice(0, 200)}`,
        `Affected People: ${Math.max(0, Number(affectedPeople) || 0)}`,
        `Locality: ${String(locality || 'Unknown').slice(0, 200)} (${latitude ?? 0}, ${longitude ?? 0})`,
        `Scoring Thresholds: CRITICAL >= ${thresholds?.criticalThreshold ?? 80}, HIGH >= ${thresholds?.highThreshold ?? 55}, MEDIUM >= ${thresholds?.mediumThreshold ?? 30}.`,
        'Nearby Active Incidents (within 5km):',
        String(candidatesText || 'None within 5 km.').slice(0, 3000),
        'Geospatial Resource Candidates:',
        String(resourcesText || 'None registered.').slice(0, 3000),
        'Provide concise English operational triage summary, priorityRationale, and missingInfoWarnings for dispatchers. Never fabricate unverified facts.',
      ].join('\n');

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [];

      if (typeof evidenceBase64 === 'string' && evidenceBase64.trim().length > 0) {
        const cleanBase64 = evidenceBase64.replace(/^data:image\/\w+;base64,/, '');
        inputBlocks.push({
          type: 'image',
          mime_type: 'image/jpeg',
          data: cleanBase64,
        });
      }
      inputBlocks.push({ type: 'text', text: promptText });

      try {
        const interaction = await runWithModelFallback(ai, (model, thinkingLevel) =>
          ai.interactions.create({
            model,
            input: inputBlocks,
            store: false,
            generation_config: { thinking_level: thinkingLevel },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: incidentResponseSchema,
            },
          })
        );

        const raw = interaction.output_text?.trim();
        if (!raw) {
          res.status(502).json({ error: 'Gemini returned empty analysis output.' });
          return;
        }
        const parsed = JSON.parse(raw);
        res.json(parsed);
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gemini incident analysis failed',
        });
      }
    }
  );

  app.post(
    '/api/ai/risk-prediction',
    requireAuth,
    rateLimit(15, 60_000),
    async (req: AuthedRequest, res) => {
      const { historicalSummary } = req.body ?? {};
      if (typeof historicalSummary !== 'string' || historicalSummary.trim().length < 5) {
        res.status(400).json({ error: 'Provide regional incident records to analyze risk zones.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const prompt = [
        'Analyze these verified regional disaster records and hazard reports to identify geographical risk zones across FLOOD, CYCLONE, EARTHQUAKE, LANDSLIDE, and FIRE.',
        'Always label this clearly as an AI-generated risk estimate based on recorded reports, never an official meteorological forecast.',
        'Records:',
        historicalSummary.slice(0, 6000),
      ].join('\n');

      try {
        const interaction = await runWithModelFallback(ai, (model, thinkingLevel) =>
          ai.interactions.create({
            model,
            input: prompt,
            store: false,
            generation_config: { thinking_level: thinkingLevel },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: riskPredictionSchema,
            },
          })
        );
        const raw = interaction.output_text?.trim();
        if (!raw) {
          res.status(502).json({ error: 'Empty risk prediction output' });
          return;
        }
        res.json(JSON.parse(raw));
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'AI risk prediction failed',
        });
      }
    }
  );

  app.post(
    '/api/ai/assistant',
    requireAuth,
    rateLimit(25, 60_000),
    async (req: AuthedRequest, res) => {
      const { question, language, locality, activeContext } = req.body ?? {};
      if (typeof question !== 'string' || question.trim().length < 3 || question.trim().length > 1000) {
        res.status(400).json({ error: 'Enter a valid question (3-1000 characters) for the emergency assistant.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const prompt = [
        'You are the ResQAI Emergency Preparedness & Safety Assistant.',
        `Respond clearly in ${typeof language === 'string' && language.trim() ? language.trim().slice(0, 40) : 'English'}.`,
        `Location Context: ${typeof locality === 'string' ? locality.slice(0, 120) : 'Unspecified'}.`,
        activeContext ? `Nearby Situation Context: ${String(activeContext).slice(0, 800)}` : '',
        `User Question: ${question.trim().slice(0, 800)}`,
        'Provide concise, practical life-safety guidance. Always include one sentence reminding the user that AI guidance assists preparedness and never overrides official evacuation or rescue authority instructions.',
      ].join('\n');

      try {
        const interaction = await runWithModelFallback(ai, (model, thinkingLevel) =>
          ai.interactions.create({
            model,
            input: prompt,
            store: false,
            generation_config: { thinking_level: thinkingLevel },
          })
        );
        const answer = interaction.output_text?.trim();
        if (!answer) {
          res.status(502).json({ error: 'Assistant returned empty output' });
          return;
        }
        res.json({ answer });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Emergency assistant failed',
        });
      }
    }
  );

  app.post(
    '/api/ai/compare-missing-person',
    requireAuth,
    rateLimit(25, 60_000),
    async (req: AuthedRequest, res) => {
      const { personName, physicalDescription, referenceBase64, candidateBase64, candidateNotes } =
        req.body ?? {};

      if (!referenceBase64 && !candidateBase64 && !candidateNotes?.trim()) {
        res.status(400).json({ error: 'Provide a candidate photo or field observation notes.' });
        return;
      }

      if (
        (typeof referenceBase64 === 'string' && referenceBase64.length > MAX_BASE64_LENGTH) ||
        (typeof candidateBase64 === 'string' && candidateBase64.length > MAX_BASE64_LENGTH)
      ) {
        res.status(400).json({ error: 'Comparison image payload exceeds maximum allowed size.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini API key is not configured on the server.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const promptText = [
        'Compare a missing person record with a newly sighted candidate report for disaster family reunification.',
        `Missing Person Name: ${String(personName || 'Unknown').slice(0, 120)}`,
        `Recorded Physical Description: ${String(physicalDescription || 'None provided').slice(0, 600)}`,
        `Field Candidate Observation: ${String(candidateNotes || 'No text notes provided').slice(0, 800)}`,
        'Evaluate visual and descriptive consistency objectively. Return similarityScore (0.0 to 1.0) and visualComparisonNotes.',
        'Always emphasize that human authority confirmation is mandatory before confirming identity.',
      ].join('\n');

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [];

      if (typeof referenceBase64 === 'string' && referenceBase64.trim().length > 0) {
        inputBlocks.push({
          type: 'image',
          mime_type: 'image/jpeg',
          data: referenceBase64.replace(/^data:image\/\w+;base64,/, ''),
        });
      }
      if (typeof candidateBase64 === 'string' && candidateBase64.trim().length > 0) {
        inputBlocks.push({
          type: 'image',
          mime_type: 'image/jpeg',
          data: candidateBase64.replace(/^data:image\/\w+;base64,/, ''),
        });
      }
      inputBlocks.push({ type: 'text', text: promptText });

      try {
        const interaction = await runWithModelFallback(ai, (model, thinkingLevel) =>
          ai.interactions.create({
            model,
            input: inputBlocks,
            store: false,
            generation_config: { thinking_level: thinkingLevel },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: faceMatchSchema,
            },
          })
        );
        const raw = interaction.output_text?.trim();
        if (!raw) {
          res.status(502).json({ error: 'Gemini returned empty comparison output.' });
          return;
        }
        res.json(JSON.parse(raw));
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Gemini face comparison failed',
        });
      }
    }
  );

  app.post('/api/ai/guidance', requireAuth, rateLimit(25, 60_000), async (req: AuthedRequest, res) => {
    const { categoryLabel, locality, language } = req.body ?? {};
    if (categoryLabel !== undefined && typeof categoryLabel !== 'string') {
      res.status(400).json({ error: 'Invalid categoryLabel' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        code: 'GEMINI_NOT_CONFIGURED',
      });
      return;
    }

    const safeCat = String(categoryLabel || 'disaster').slice(0, 80);
    const safeLoc = String(locality || 'their current location').slice(0, 120);
    const safeLang = typeof language === 'string' && language.trim() ? language.trim().slice(0, 40) : 'English';

    const prompt = `Provide clear, actionable, concise emergency survival instructions (5 bullet points max) in ${safeLang} for a citizen experiencing a ${safeCat} near ${safeLoc}. Include immediate life-safety actions, evacuation prep, and signal tips. End with a note reminding them to follow official local rescue directives.`;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      const stream = await runWithModelFallback(ai, (model, thinkingLevel) =>
        ai.interactions.create({
          model,
          input: prompt,
          stream: true,
          store: false,
          generation_config: { thinking_level: thinkingLevel },
        })
      );

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
        }
      }
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini guidance stream failed';
      res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
      res.end();
    }
  });

  if (includeViteOrStatic) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.join(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return app;
}

const isTestEnv = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
if (!isTestEnv) {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`ResQAI server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start ResQAI server:', err);
      process.exit(1);
    });
}
