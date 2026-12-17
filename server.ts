import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Request, Response, NextFunction, Express } from 'express';
import { GoogleGenAI } from '@google/genai';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))
  : { projectId: '' };

const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim() || '';
const configProjectId =
  typeof firebaseConfig.projectId === 'string' ? firebaseConfig.projectId.trim() : '';
const FIREBASE_PROJECT_ID: string =
  configProjectId &&
  envProjectId &&
  envProjectId !== configProjectId &&
  !process.env.VITE_FIREBASE_PROJECT_ID?.trim()
    ? configProjectId
    : envProjectId || configProjectId || '';
const FIREBASE_DATABASE_ID: string =
  process.env.FIREBASE_DATABASE_ID?.trim() || firebaseConfig.firestoreDatabaseId || '';
const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  'adarshverma7376@gmail.com',
  'adarshverma7377@gmail.com',
]);
const PORT = Number(process.env.PORT || 3000);

export interface ResolvedAdminCredentials {
  enabled: boolean;
  reason?: string;
  serviceAccount?: ServiceAccount & { project_id?: string };
}

function parseServiceAccountJson(raw: string): (ServiceAccount & { project_id?: string }) | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let jsonText = trimmed;
  if (!trimmed.startsWith('{')) {
    try {
      jsonText = Buffer.from(trimmed, 'base64').toString('utf8').trim();
    } catch {
      return null;
    }
  }
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    if (
      typeof parsed.client_email === 'string' &&
      typeof parsed.private_key === 'string' &&
      parsed.client_email.includes('@') &&
      parsed.private_key.includes('BEGIN PRIVATE KEY')
    ) {
      return {
        projectId: typeof parsed.project_id === 'string' ? parsed.project_id.trim() : undefined,
        project_id: typeof parsed.project_id === 'string' ? parsed.project_id.trim() : undefined,
        clientEmail: parsed.client_email.trim(),
        privateKey: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveAdminCredentials(
  env: NodeJS.ProcessEnv = process.env,
  expectedProjectId: string = FIREBASE_PROJECT_ID
): ResolvedAdminCredentials {
  let candidate: (ServiceAccount & { project_id?: string }) | null;

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) {
    candidate = parseServiceAccountJson(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!candidate) {
      return {
        enabled: false,
        reason: 'FIREBASE_SERVICE_ACCOUNT_JSON is malformed or missing client_email / private_key.',
      };
    }
  } else if (env.FIREBASE_CLIENT_EMAIL?.trim() || env.FIREBASE_PRIVATE_KEY?.trim()) {
    const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim() || '';
    const privateKey = (env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
    if (!clientEmail.includes('@') || !privateKey.includes('BEGIN PRIVATE KEY')) {
      return {
        enabled: false,
        reason: 'FIREBASE_CLIENT_EMAIL or FIREBASE_PRIVATE_KEY is incomplete or invalid.',
      };
    }
    candidate = {
      projectId: env.FIREBASE_PROJECT_ID?.trim() || expectedProjectId || undefined,
      project_id: env.FIREBASE_PROJECT_ID?.trim() || expectedProjectId || undefined,
      clientEmail,
      privateKey,
    };
  } else if (env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    const credPath = env.GOOGLE_APPLICATION_CREDENTIALS.trim();
    if (!fs.existsSync(credPath)) {
      return {
        enabled: false,
        reason: 'GOOGLE_APPLICATION_CREDENTIALS points to a missing file.',
      };
    }
    candidate = parseServiceAccountJson(fs.readFileSync(credPath, 'utf8'));
    if (!candidate) {
      return {
        enabled: false,
        reason: 'GOOGLE_APPLICATION_CREDENTIALS file is not a valid Firebase service-account JSON.',
      };
    }
  } else {
    return {
      enabled: false,
      reason:
        'Firebase Admin SDK credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON, FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY, or GOOGLE_APPLICATION_CREDENTIALS.',
    };
  }

  const credProjectId = candidate.projectId || candidate.project_id || '';
  if (expectedProjectId && credProjectId && credProjectId !== expectedProjectId) {
    return {
      enabled: false,
      reason: `Service account project_id (${credProjectId}) does not match configured Firebase projectId (${expectedProjectId}).`,
    };
  }

  return {
    enabled: true,
    serviceAccount: candidate,
  };
}

function getAdminApp() {
  if (getApps().length) {
    return getApp();
  }
  const resolved = resolveAdminCredentials();
  if (!resolved.enabled || !resolved.serviceAccount) {
    const err = new Error(
      resolved.reason ||
        'Firebase Admin SDK provisioning is disabled until valid production credentials are configured.'
    ) as Error & { code?: string };
    err.code = 'FIREBASE_ADMIN_NOT_CONFIGURED';
    throw err;
  }
  return initializeApp({
    credential: cert(resolved.serviceAccount),
    ...(FIREBASE_PROJECT_ID ? { projectId: FIREBASE_PROJECT_ID } : {}),
  });
}

function getAdminAuth() {
  return getAuth(getAdminApp());
}

function getAdminDb() {
  const adminApp = getAdminApp();
  return FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)'
    ? getFirestore(adminApp, FIREBASE_DATABASE_ID)
    : getFirestore(appOrDefault(adminApp));
}

function appOrDefault<T>(val: T): T {
  return val;
}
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

export interface AdminUserLookupResult {
  role: string;
  active: boolean;
}

export interface AdminCreateUserParams {
  displayName: string;
  email: string;
  role: 'CITIZEN' | 'RESPONDER' | 'AUTHORITY';
  department?: string;
  region?: string;
  phone?: string;
  password?: string;
  actor: {
    uid: string;
    email: string;
    role: string;
  };
}

export interface AdminCreateUserResponse {
  user: {
    id: string;
    userId: string;
    displayName: string;
    email: string;
    phone?: string | null;
    role: 'CITIZEN' | 'RESPONDER' | 'AUTHORITY';
    department?: string | null;
    region?: string | null;
    active: boolean;
  };
  passwordSetupLink?: string;
}

export interface CreateAppOptions {
  verifyToken?: (token: string) => Promise<VerifiedFirebaseUser>;
  getUserProfileForAuth?: (uid: string) => Promise<AdminUserLookupResult | null>;
  adminCreateUserHandler?: (params: AdminCreateUserParams) => Promise<AdminCreateUserResponse>;
  adminProvisioningEnabled?: boolean;
  includeViteOrStatic?: boolean;
  rateLimitOverride?: number;
  allowedOrigins?: string[];
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

export function isAllowedCorsOrigin(
  origin: string,
  req: Request,
  extraAllowedOrigins: string[] = []
): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const host = req.get('host')?.trim().toLowerCase();
  if (host) {
    const proto = (req.protocol || 'http').toLowerCase();
    if (normalized === `${proto}://${host}` || normalized === `https://${host}` || normalized === `http://${host}`) {
      return true;
    }
  }

  const allowedSet = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  if (process.env.RENDER_EXTERNAL_URL?.trim()) {
    allowedSet.add(normalizeOrigin(process.env.RENDER_EXTERNAL_URL));
  }
  for (const raw of (process.env.ALLOWED_ORIGINS || '').split(',')) {
    if (raw.trim()) allowedSet.add(normalizeOrigin(raw));
  }
  for (const raw of extraAllowedOrigins) {
    if (raw.trim()) allowedSet.add(normalizeOrigin(raw));
  }

  return allowedSet.has(normalized);
}

function isAdminIamError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const code = String((err as { code?: unknown })?.code ?? '').toLowerCase();
  return (
    msg.includes('permission_denied') ||
    msg.includes('insufficient permission') ||
    msg.includes('could not load the default credentials') ||
    msg.includes('caller does not have permission') ||
    msg.includes('identitytoolkit.googleapis.com') ||
    code.includes('permission-denied') ||
    code.includes('auth/insufficient-permission')
  );
}

export async function createApp(options: CreateAppOptions = {}): Promise<Express> {
  const verifyToken = options.verifyToken ?? verifyFirebaseIdToken;
  const includeViteOrStatic = options.includeViteOrStatic ?? true;
  const extraAllowedOrigins = options.allowedOrigins ?? [];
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

  // Restricted CORS policy for /api/* (never wildcard '*')
  app.use('/api', (req, res, next) => {
    res.setHeader('Vary', 'Origin');
    const originHeader = req.headers.origin;
    if (!originHeader) {
      next();
      return;
    }
    if (!isAllowedCorsOrigin(originHeader, req, extraAllowedOrigins)) {
      res.status(403).json({ error: 'Origin not allowed by CORS policy' });
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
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

  const lookupUserProfileForAuth =
    options.getUserProfileForAuth ??
    (async (uid: string): Promise<AdminUserLookupResult | null> => {
      const snap = await getAdminDb().collection('users').doc(uid).get();
      if (!snap.exists) return null;
      const data = snap.data() ?? {};
      return {
        role: String(data.role ?? 'CITIZEN'),
        active: data.active !== false,
      };
    });

  const isAdminProvisioningAvailable = (): boolean => {
    if (options.adminCreateUserHandler) return true;
    if (typeof options.adminProvisioningEnabled === 'boolean') {
      return options.adminProvisioningEnabled;
    }
    return resolveAdminCredentials().enabled;
  };

  async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!options.getUserProfileForAuth && !isAdminProvisioningAvailable()) {
      const credStatus = resolveAdminCredentials();
      res.status(503).json({
        error:
          credStatus.reason ||
          'Firebase Admin SDK provisioning is disabled until valid production credentials are configured.',
        code: 'FIREBASE_ADMIN_NOT_CONFIGURED',
      });
      return;
    }
    try {
      const profile = await lookupUserProfileForAuth(req.user.uid);
      if (profile) {
        if (!profile.active) {
          res.status(403).json({ error: 'Account is suspended and cannot access admin operations.' });
          return;
        }
        if (profile.role !== 'ADMIN') {
          res.status(403).json({ error: 'Administrator privileges required.' });
          return;
        }
        next();
        return;
      }

      const emailLower = (req.user.email || '').trim().toLowerCase();
      if (req.user.email_verified === true && BOOTSTRAPPED_ADMIN_EMAILS.has(emailLower)) {
        next();
        return;
      }

      res.status(403).json({ error: 'Administrator privileges required.' });
    } catch (err) {
      if ((err as { code?: unknown })?.code === 'FIREBASE_ADMIN_NOT_CONFIGURED') {
        res.status(503).json({
          error:
            err instanceof Error
              ? err.message
              : 'Firebase Admin SDK provisioning is disabled until valid production credentials are configured.',
          code: 'FIREBASE_ADMIN_NOT_CONFIGURED',
        });
        return;
      }
      if (isAdminIamError(err)) {
        res.status(503).json({
          error:
            'Firebase Admin SDK lacks IAM permissions (roles/datastore.user, roles/firebaseauth.admin) on this project.',
          code: 'FIREBASE_ADMIN_IAM_REQUIRED',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to verify administrator privileges.' });
    }
  }

  const defaultAdminCreateUser = async (
    params: AdminCreateUserParams
  ): Promise<AdminCreateUserResponse> => {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    try {
      await adminAuth.getUserByEmail(params.email);
      const conflictErr = new Error('An account with this email already exists.') as Error & {
        status?: number;
      };
      conflictErr.status = 409;
      throw conflictErr;
    } catch (err) {
      const code = String((err as { code?: unknown })?.code ?? '');
      if ((err as { status?: number })?.status === 409) {
        throw err;
      }
      if (code !== 'auth/user-not-found') {
        throw err;
      }
    }

    const authRecord = await adminAuth.createUser({
      email: params.email,
      displayName: params.displayName,
      emailVerified: true,
      ...(params.password ? { password: params.password } : {}),
    });

    const userRef = adminDb.collection('users').doc(authRecord.uid);
    const auditRef = adminDb.collection('audit_logs').doc();
    const userPayload: Record<string, unknown> = {
      userId: authRecord.uid,
      displayName: params.displayName,
      email: params.email,
      role: params.role,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (params.phone) userPayload.phone = params.phone;
    if (params.department) userPayload.department = params.department;
    if (params.region) userPayload.region = params.region;

    try {
      const batch = adminDb.batch();
      batch.create(userRef, userPayload);
      batch.create(auditRef, {
        actorId: params.actor.uid,
        actorEmail: params.actor.email,
        actorRole: params.actor.role,
        action: 'ADMIN_CREATE_USER',
        targetType: 'USER',
        targetId: authRecord.uid,
        details: `Provisioned ${params.role} account for ${params.email}${
          params.department ? ` (${params.department}${params.region ? ` · ${params.region}` : ''})` : ''
        }`,
        createdAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      await adminAuth.deleteUser(authRecord.uid).catch(() => undefined);
      throw err;
    }

    let passwordSetupLink: string | undefined;
    if (!params.password) {
      try {
        passwordSetupLink = await adminAuth.generatePasswordResetLink(params.email);
      } catch {
        // User record and Firestore profile remain valid even if reset link generation is unavailable
      }
    }

    return {
      user: {
        id: authRecord.uid,
        userId: authRecord.uid,
        displayName: params.displayName,
        email: params.email,
        phone: params.phone ?? null,
        role: params.role,
        department: params.department ?? null,
        region: params.region ?? null,
        active: true,
      },
      ...(passwordSetupLink ? { passwordSetupLink } : {}),
    };
  };

  const executeAdminCreateUser = options.adminCreateUserHandler ?? defaultAdminCreateUser;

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
    const adminCreds = resolveAdminCredentials();
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      adminProvisioningEnabled: adminCreds.enabled,
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIREBASE_DATABASE_ID || '(default)',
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
    '/api/admin/users',
    requireAuth,
    requireAdmin,
    rateLimit(20, 60_000),
    async (req: AuthedRequest, res) => {
      const { displayName, email, role, department, region, phone, password } = req.body ?? {};
      const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanRole = typeof role === 'string' ? role.trim().toUpperCase() : '';
      const cleanDept = typeof department === 'string' ? department.trim() : '';
      const cleanRegion = typeof region === 'string' ? region.trim() : '';
      const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
      const cleanPassword = typeof password === 'string' ? password : '';

      if (cleanName.length < 2 || cleanName.length > 80) {
        res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 120) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (!['CITIZEN', 'RESPONDER', 'AUTHORITY'].includes(cleanRole)) {
        res.status(400).json({ error: 'Role must be CITIZEN, RESPONDER, or AUTHORITY.' });
        return;
      }
      if (
        (cleanRole === 'RESPONDER' || cleanRole === 'AUTHORITY') &&
        (cleanDept.length < 2 || cleanRegion.length < 2)
      ) {
        res.status(400).json({
          error: 'Department and region are required when provisioning Responder or Authority accounts.',
        });
        return;
      }
      if (cleanDept.length > 80 || cleanRegion.length > 80 || cleanPhone.length > 30) {
        res.status(400).json({ error: 'Department, region, or phone exceeds maximum length.' });
        return;
      }
      if (cleanPassword.length > 0 && (cleanPassword.length < 8 || cleanPassword.length > 128)) {
        res.status(400).json({ error: 'Temporary password must be between 8 and 128 characters.' });
        return;
      }

      try {
        if (!isAdminProvisioningAvailable()) {
          const credStatus = resolveAdminCredentials();
          res.status(503).json({
            error:
              credStatus.reason ||
              'Firebase Admin SDK provisioning is disabled until valid production credentials are configured.',
            code: 'FIREBASE_ADMIN_NOT_CONFIGURED',
          });
          return;
        }
        const result = await executeAdminCreateUser({
          displayName: cleanName,
          email: cleanEmail,
          role: cleanRole as 'CITIZEN' | 'RESPONDER' | 'AUTHORITY',
          ...(cleanDept ? { department: cleanDept } : {}),
          ...(cleanRegion ? { region: cleanRegion } : {}),
          ...(cleanPhone ? { phone: cleanPhone } : {}),
          ...(cleanPassword ? { password: cleanPassword } : {}),
          actor: {
            uid: req.user!.uid,
            email: req.user!.email || 'admin@resqai.app',
            role: 'ADMIN',
          },
        });
        res.status(201).json(result);
      } catch (err) {
        const status = (err as { status?: number })?.status;
        const code = String((err as { code?: unknown })?.code ?? '');
        if (code === 'FIREBASE_ADMIN_NOT_CONFIGURED') {
          res.status(503).json({
            error:
              err instanceof Error
                ? err.message
                : 'Firebase Admin SDK provisioning is disabled until valid production credentials are configured.',
            code: 'FIREBASE_ADMIN_NOT_CONFIGURED',
          });
          return;
        }
        if (status === 409 || code === 'auth/email-already-exists') {
          res.status(409).json({ error: 'An account with this email already exists.' });
          return;
        }
        if (isAdminIamError(err)) {
          res.status(503).json({
            error:
              'Firebase Admin SDK lacks IAM permissions (roles/firebaseauth.admin and roles/datastore.user) on this Firebase project.',
            code: 'FIREBASE_ADMIN_IAM_REQUIRED',
          });
          return;
        }
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to create user account.',
        });
      }
    }
  );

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

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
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
