import React from 'react';
import { Link } from 'react-router-dom';
import { Database, Lock, ShieldCheck, Smartphone } from 'lucide-react';
import heroCommandImg from '../../assets/images/hero_command_center_1797447759932.jpg';
import { PublicLayout } from '../../components/PublicLayout';

export const AboutPage: React.FC = () => {
  return (
    <PublicLayout>
      <section className="bg-[#0A223C] text-white py-14">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            About ResQAI
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl">
            Designed for zero-loss emergency coordination across citizens, responders, and command
          </h1>
          <p className="text-base text-slate-200 max-w-3xl leading-relaxed">
            During floods, earthquakes, fires, and structural collapses, cellular networks
            congest and fragmented dispatch channels delay rescue. ResQAI bridges mobile field
            resilience and browser-accessible operations on one shared cloud architecture.
          </p>
        </div>
      </section>

      <section className="py-14 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <img
              src={heroCommandImg}
              alt="ResQAI unified operations desk"
              className="w-full h-72 object-cover rounded-xl border border-slate-200"
            />
            <div className="space-y-4">
              <h2 className="font-display font-bold text-2xl text-[#0A223C]">
                Unified Cloud & Offline-First Architecture
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                ResQAI stores local SOS payloads inside IndexedDB whenever connectivity drops,
                attaching unique idempotency keys so reconnecting never duplicates an emergency
                ticket. Server-side Gemini AI triage runs securely behind verified Firebase token
                authorization, with deterministic rule-based scoring ready whenever external AI is
                unavailable.
              </p>
              <Link
                to="/features"
                className="inline-block px-4 py-2 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52]"
              >
                Explore Technical Features
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                icon: Lock,
                title: 'Verified Security Rules',
                text: 'Strict Firestore rules prevent self-elevation of roles, isolate private PII, and log administrative overrides.',
              },
              {
                icon: Database,
                title: 'Shared Operational Truth',
                text: 'Web and mobile teams operate against the same real-time Firestore database, incident timelines, and facility records.',
              },
              {
                icon: Smartphone,
                title: 'Installable PWA',
                text: 'Installable directly on desktop, Android, and iOS browsers with service worker caching and offline queue durability.',
              },
              {
                icon: ShieldCheck,
                title: 'Human-in-the-Loop AI',
                text: 'AI urgency scores and missing-person candidate matches always require authorized human confirmation.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="border border-slate-200 rounded-xl p-5">
                  <Icon className="w-5 h-5 text-[#D92D20] mb-3" />
                  <h3 className="font-display font-bold text-base text-[#0A223C] mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
