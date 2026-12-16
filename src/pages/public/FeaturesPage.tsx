import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Brain,
  Building2,
  FileSearch,
  MapPin,
  ShieldAlert,
  Sliders,
  Users,
  WifiOff,
} from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';

const FEATURE_GROUPS = [
  {
    icon: ShieldAlert,
    title: 'Citizen SOS & Evidence Capture',
    bullets: [
      'Browser GPS lock with manual coordinate override fallback',
      '8 structured hazard categories with casualty count estimation',
      'Client-side canvas image compression (<300 KB JPEG) for scene evidence',
      'Streaming Gemini and offline emergency safety instructions',
    ],
  },
  {
    icon: WifiOff,
    title: 'IndexedDB Offline Queue & Sync',
    bullets: [
      'Zero-loss local queue when operating offline or on congested networks',
      'Automatic background synchronization upon network recovery',
      'Idempotency keys prevent duplicate server incident creation',
      'Manual sync trigger and retry diagnostics inside workspace header',
    ],
  },
  {
    icon: Brain,
    title: 'AI Triage & Duplicate Detection',
    bullets: [
      'Server-side Gemini evaluation of text descriptions and scene photos',
      'Configurable priority score (0–100) and urgency indicator extraction',
      'Nearby incident duplicate comparison within a 5 km radius',
      'Automatic deterministic keyword + casualty + Haversine fallback offline',
    ],
  },
  {
    icon: MapPin,
    title: 'Geospatial Command & Clustering',
    bullets: [
      'Interactive Leaflet OpenStreetMap layer with offline vector grid mode',
      '1.8 km Haversine incident clustering for mass-event visibility',
      'Real-time pins for rescue units, hospitals, and emergency shelters',
      'Direct tactical route vectors and navigation deep-links for responders',
    ],
  },
  {
    icon: Building2,
    title: 'Facility & Resource Management',
    bullets: [
      'Live tracking of hospital bed availability and shelter capacity',
      'Automatic ranking of nearest open facilities per incident category',
      'One-click regional infrastructure seeding for command centers',
      'Authority and Admin creation and capacity status controls',
    ],
  },
  {
    icon: Users,
    title: 'Missing-Person Identification',
    bullets: [
      'Publicly visible missing-person registry for signed-in responders & citizens',
      'AI photo + physical descriptor similarity evaluation',
      'Explicit human Authority verification gate before marking Verified Found',
      'Full verification audit trail linked to reviewing officer UID',
    ],
  },
  {
    icon: Activity,
    title: 'Responder Dispatch & Telemetry',
    bullets: [
      'Real-time mission queue ordered by AI priority score',
      'Status lifecycle progression: Dispatched → En Route → Rescue In Progress → Resolved',
      'Unit availability broadcasting (Available, Deployed, Off Duty) + live GPS',
      'Automatic unit release back to Available upon mission resolution',
    ],
  },
  {
    icon: Sliders,
    title: 'Governance, RBAC & Thresholds',
    bullets: [
      'Strict Firestore security rules enforcing 4-role separation',
      'Dynamic Critical, High, and Medium AI threshold tuning',
      'Toggleable Gemini triage, duplicate checks, and maintenance mode',
      'Immutable audit logs recording overrides, dispatches, and RBAC changes',
    ],
  },
  {
    icon: FileSearch,
    title: 'Real-Time Alerts & PWA Install',
    bullets: [
      'In-app unread notification feed derived from live incident & match updates',
      'Optional Web Notification alerts for newly escalated Critical SOS events',
      'Installable Progressive Web App for desktop, Android, and iOS browsers',
      'Persisted read-state tracking in IndexedDB',
    ],
  },
];

export const FeaturesPage: React.FC = () => {
  return (
    <PublicLayout>
      <section className="bg-[#0A223C] text-white py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            Platform Features
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl">
            Every operational tool required from first SOS to recovery
          </h1>
          <p className="text-base text-slate-200 max-w-3xl">
            Built directly around ResQAI’s verified cloud schema, server-side Gemini triage API,
            and offline-first IndexedDB storage engine.
          </p>
        </div>
      </section>

      <section className="py-14 bg-[#F4F7FB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURE_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <div key={group.title} className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="w-10 h-10 rounded-lg bg-[#0A223C] text-white flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-display font-bold text-lg text-[#0A223C] mb-3">
                  {group.title}
                </h2>
                <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
                  {group.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <span className="font-bold text-[#D92D20]">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 text-center">
          <Link
            to="/login"
            className="inline-block px-6 py-3 rounded-lg bg-[#D92D20] text-white text-sm font-bold hover:bg-[#B42318]"
          >
            Sign In to Launch Console
          </Link>
        </div>
      </section>
    </PublicLayout>
  );
};
