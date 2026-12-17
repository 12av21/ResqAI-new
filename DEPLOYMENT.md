# ResQAI Render & Firebase Deployment Guide

## 1. Prerequisites

- Node.js 20+ (Node 22 configured in `render.yaml`) and npm (`package-lock.json` committed for `npm ci`)
- Firebase project `gen-lang-client-0158654713` with Firestore database `ai-studio-resqainew-d2ba1536-69e1-4110-bd04-6e3190a02c1f`
- Firebase Authentication providers enabled in Firebase Console: **Google** and **Email/Password**
- Optional: `GEMINI_API_KEY` for live Gemini incident triage, risk prediction, streaming guidance, and missing-person comparison
- Production Firebase service-account credentials for `gen-lang-client-0158654713` stored in Render Secrets to enable Admin SDK user provisioning (`POST /api/admin/users`)

## 2. Production Build & Verification

```bash
npm ci
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`npm run build` outputs the compiled PWA frontend bundle (including Workbox service worker and `manifest.webmanifest`) into `dist/`.

## 3. Render Web Service Settings

`render.yaml` defines these exact production settings:

- **Runtime**: Node
- **Build Command**: `npm ci && npm run build`
- **Start Command**: `npm start` (`NODE_ENV=production tsx server.ts`)
- **Health Check Path**: `/api/health`
- **Server Binding**: Express binds `0.0.0.0` on `process.env.PORT || 3000`, serves `/api/*`, returns `404` JSON for unknown `/api/*` paths, serves `dist/` statically in production, and falls back to `dist/index.html` for SPA routes.

## 4. Deploying Reviewed Firestore Rules & Indexes

Review `firestore.rules` carefully before deploying, then run:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project gen-lang-client-0158654713
```

## 5. Firebase Authorized Domains Checklist

In **Firebase Console → Authentication → Settings → Authorized domains**, add your public Render domain (for example, `resqai-web.onrender.com` and any custom domain) so Google Sign-In popups succeed without `auth/unauthorized-domain`.
