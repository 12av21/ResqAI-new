import React from 'react';
import { PublicLayout } from '../../components/PublicLayout';

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <PublicLayout>
      <section className="bg-[#0A223C] text-white py-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            Legal & Data Governance
          </p>
          <h1 className="font-display font-bold text-3xl">ResQAI Privacy Policy</h1>
          <p className="text-sm text-slate-300">Effective Date: 2026</p>
        </div>
      </section>

      <section className="py-12 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 text-sm text-slate-700 leading-relaxed">
          <div>
            <h2 className="font-display font-bold text-lg text-[#0A223C] mb-2">
              1. Information Collected During Emergency Operations
            </h2>
            <p>
              When you sign in with Google, ResQAI stores your verified email address, display
              name, optional phone number, and assigned operational role inside your isolated user
              profile. When submitting SOS reports or missing-person notices, we collect the
              coordinates, descriptions, casualty estimates, and compressed scene photographs you
              explicitly attach.
            </p>
          </div>

          <div>
            <h2 className="font-display font-bold text-lg text-[#0A223C] mb-2">
              2. Offline Browser Storage (IndexedDB & Service Worker)
            </h2>
            <p>
              To preserve SOS submissions during network outages, ResQAI caches pending reports,
              notification read markers, and public facility snapshots locally inside your
              browser’s IndexedDB storage. Queued reports are removed from local storage once
              confirmed by the cloud database.
            </p>
          </div>

          <div>
            <h2 className="font-display font-bold text-lg text-[#0A223C] mb-2">
              3. Access Control & Role Isolation
            </h2>
            <p>
              Database security rules restrict personal incident records to the reporting Citizen,
              explicitly assigned Responders, and verified Authority or Admin personnel. Regular
              users cannot inspect other citizens’ private SOS reports or modify privileged roles.
            </p>
          </div>

          <div>
            <h2 className="font-display font-bold text-lg text-[#0A223C] mb-2">
              4. AI Triage & Human Oversight
            </h2>
            <p>
              When online and enabled by system settings, incident descriptions and evidence images
              are evaluated through our server-side Gemini AI service solely to estimate urgency
              scores, detect duplicates, and evaluate missing-person candidate similarity. All
              rescue dispatches and missing-person confirmations require explicit human Authority
              verification.
            </p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
