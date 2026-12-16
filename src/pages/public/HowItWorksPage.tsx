import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Brain, CheckCircle2, Radio, Send, ShieldCheck } from 'lucide-react';
import { PublicLayout } from '../../components/PublicLayout';

const STAGES = [
  {
    num: '01',
    icon: Send,
    title: 'Citizen Reports SOS (Online or Offline)',
    role: 'Citizen Role',
    detail:
      'Citizens lock GPS coordinates, choose the hazard category, attach compressed photo evidence, and submit. If the network is offline, IndexedDB persists the report safely and syncs automatically once connectivity returns.',
  },
  {
    num: '02',
    icon: Brain,
    title: 'Dual-Engine AI Triage & Resource Ranking',
    role: 'Server Gemini + Rule Fallback',
    detail:
      'Our verified server endpoint invokes Gemini to assess urgency (0–100), detect potential duplicates within 5 km, and summarize critical risks. Haversine spatial matching ranks nearest available rescue teams, trauma hospitals, and open shelters.',
  },
  {
    num: '03',
    icon: ShieldCheck,
    title: 'Authority Verification & Dispatch',
    role: 'Authority Command',
    detail:
      'Command operators inspect incidents on the clustered map or priority queue, verify reports, override AI priority scores with logged justification if needed, merge duplicates, and dispatch rescue teams.',
  },
  {
    num: '04',
    icon: Radio,
    title: 'Field Execution & Live Timeline Sync',
    role: 'Responder & Citizen',
    detail:
      'Assigned responders receive mission coordinates, navigate directly to the incident, update rescue progress (En Route, Rescue In Progress, Resolved), and stream live status updates back to the citizen.',
  },
];

export const HowItWorksPage: React.FC = () => {
  return (
    <PublicLayout>
      <section className="bg-[#0A223C] text-white py-14">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            Operational Workflow
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl">
            How ResQAI moves an emergency from distress call to rescue
          </h1>
          <p className="text-base text-slate-200 max-w-3xl">
            A four-stage pipeline built for reliability, transparent human oversight, and rapid
            geospatial dispatch.
          </p>
        </div>
      </section>

      <section className="py-14 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          {STAGES.map((stage) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.num}
                className="border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col md:flex-row gap-6 items-start"
              >
                <div className="flex items-center gap-4 shrink-0">
                  <span className="font-mono font-bold text-2xl text-[#D92D20]">
                    {stage.num}
                  </span>
                  <div className="w-12 h-12 rounded-xl bg-[#0A223C] text-white flex items-center justify-center">
                    <Icon className="w-6 h-6" />
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {stage.role}
                  </p>
                  <h2 className="font-display font-bold text-xl text-[#0A223C]">
                    {stage.title}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{stage.detail}</p>
                </div>
              </div>
            );
          })}

          <div className="bg-[#F4F7FB] border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#067647] font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                Zero-Privilege-Escalation Access Control
              </div>
              <p className="text-xs text-slate-600">
                New accounts default to Citizen; elevated Responder, Authority, and Admin roles are
                assigned strictly by verified Administrators.
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] shrink-0"
            >
              Sign In Now <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
