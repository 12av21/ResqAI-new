# ResQAI Deployment Guide

## 1. Prerequisites

- Node.js 20+ and npm
- Firebase project (`gen-lang-client-0158654713`) with Firestore database `ai-studio-resqainew-d2ba1536-69e1-4110-bd04-6e3190a02c1f` and Google Sign-In enabled
- Optional: `GEMINI_API_KEY` configured in your hosting environment for live Gemini triage, risk prediction, streaming survival guidance, and vision comparison

## 2. Production Build & Verification

```bash
npm install
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`npm run build` outputs the compiled PWA frontend bundle (including Workbox service worker and `manifest.webmanifest`) into `dist/`.

## 3. Starting the Production Server

```bash
NODE_ENV=production PORT=3000 npm run start
```

Express (`server.ts`) serves both the `/api/*` endpoints and the SPA from `dist/`. Verify server readiness via:

```bash
curl http://localhost:3000/api/health
```

## 4. Deploying Firestore Rules & Indexes

When updating `firestore.rules` or `firestore.indexes.json`:

```bash
firebase deploy --only firestore:rules,firestore:indexes --project gen-lang-client-0158654713
```

## 5. Firebase Authorized Domains Checklist

In the Firebase Console -> Authentication -> Settings -> Authorized domains, ensure your production domain (e.g., Cloud Run URL or custom domain) is listed so Google Sign-In popups succeed without `auth/unauthorized-domain`.
