import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Brain,
  Building2,
  CheckCircle2,
  Compass,
  Database,
  Layers,
  MapPin,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import heroCommandImg from '../../assets/images/hero_command_center_1797447759932.jpg';
import featureAiImg from '../../assets/images/feature_ai_triage_1797447759570.jpg';
import featureFieldImg from '../../assets/images/feature_field_rescue_1797447762193.jpg';
import { PublicLayout } from '../../components/PublicLayout';
import { getRoleDashboardPath, useResQ } from '../../context/ResQContext';

export const HomePage: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    allIncidents,
    myIncidents,
    assignedIncidents,
    rescueTeams,
    facilities,
    missingPersons,
    offlineQueue,
  } = useResQ();

  const consolePath = userProfile ? getRoleDashboardPath(userProfile.role) : '/login';
  const emergencySosPath = firebaseUser ? '/citizen' : '/login?intent=sos';

  const visibleIncidentCount =
    allIncidents.length > 0
      ? allIncidents.length
      : assignedIncidents.length > 0
        ? assignedIncidents.length
        : myIncidents.length;

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="bg-[#0A223C] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#FCA5A5]">
              Resilient Emergency Operations & AI Triage
            </p>
            <h1 className="font-display font-bold text-3xl sm:text-4xl lg:text-5xl leading-[1.12] tracking-tight text-white">
              ResQAI – AI Powered Resilient Disaster Response System
            </h1>
            <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              An intelligent, connected and resilient disaster response platform that brings
              citizens, rescue teams and authorities together to save lives.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to={firebaseUser ? consolePath : '/login'}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white text-[#0A223C] text-sm font-bold hover:bg-slate-100 transition-colors"
              >
                {firebaseUser ? 'Open My Dashboard' : 'Get Started'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/features"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/25 text-white text-sm font-semibold hover:bg-white/10 transition-colors"
              >
                <Compass className="w-4 h-4" />
                Explore Platform
              </Link>
              <Link
                to={emergencySosPath}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#D92D20] text-white text-sm font-bold hover:bg-[#B42318] transition-colors"
              >
                <ShieldAlert className="w-4 h-4" />
                Emergency SOS
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-xl overflow-hidden border border-white/15 bg-[#102E52]">
              <img
                src={heroCommandImg}
                alt="ResQAI geospatial disaster response command operations center"
                className="w-full h-72 sm:h-80 object-cover"
              />
              <div className="p-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-200">
                <span>Role-Protected Command · Offline PWA Sync</span>
                <span className="font-mono text-[#FCA5A5]">LIVE TRIAGE READY</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Connected Metrics or Verified System Architecture */}
      <section className="bg-[#F4F7FB] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          {firebaseUser ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <h2 className="font-display font-bold text-lg text-[#0A223C]">
                  Live Workspace Telemetry ({userProfile?.role ?? 'AUTHENTICATED'})
                </h2>
                <Link
                  to={consolePath}
                  className="text-xs font-semibold text-[#D92D20] hover:underline"
                >
                  Go to live console →
                </Link>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Accessible Incidents</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
                    {visibleIncidentCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Registered Rescue Units</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
                    {rescueTeams.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Hospitals & Shelters</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
                    {facilities.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">
                    Missing Cases / Local Queue
                  </p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
                    {missingPersons.length} / {offlineQueue.length}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <h2 className="font-display font-bold text-lg text-[#0A223C]">
                  Verified Platform Architecture
                </h2>
                <p className="text-xs text-slate-600">
                  Live database telemetry becomes visible after authenticated sign-in.
                </p>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Dedicated Role Workspaces</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
                    4 Roles
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Citizen, Responder, Authority, Admin
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Supported Hazard Classes</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
                    8 Categories
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Flood, Quake, Fire, Collapse, Hazmat
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Triage Continuity</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1">
                    Dual-Engine
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Gemini AI + deterministic rule fallback
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-xs font-medium text-slate-500">Offline Resilience</p>
                  <p className="font-display font-bold text-2xl text-[#0A223C] mt-1">
                    IndexedDB PWA
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Zero-loss queue with auto-sync
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-wider text-[#D92D20] mb-2">
              End-to-End Capabilities
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0A223C]">
              Built for unstable networks and high-pressure emergency coordination
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: WifiOff,
                title: 'Offline SOS Queue & Auto-Sync',
                desc: 'Citizens can file geotagged SOS reports with compressed evidence offline. IndexedDB stores reports with idempotency keys and syncs automatically upon reconnection.',
              },
              {
                icon: Brain,
                title: 'Gemini AI Triage + Rule Fallback',
                desc: 'Server-side Gemini analysis scores urgency (0–100), flags duplicate reports within 5 km, and ranks nearby teams. Deterministic rules take over offline or under load.',
              },
              {
                icon: MapPin,
                title: 'Live Geospatial Command Map',
                desc: 'Interactive OpenStreetMap operations view with 1.8 km incident clustering, severity color halos, rescue unit vectors, and hospital/shelter capacity markers.',
              },
              {
                icon: Radio,
                title: 'Responder Mission Execution',
                desc: 'Field units receive assigned dispatches, navigate to coordinates, update live status (En Route, Rescue In Progress, Resolved), and broadcast GPS availability.',
              },
              {
                icon: Building2,
                title: 'Hospital & Shelter Capacity',
                desc: 'Track real-time bed counts, shelter spaces, emergency capabilities, and Haversine distances from every active emergency scene.',
              },
              {
                icon: Users,
                title: 'Missing-Person Identification',
                desc: 'Register missing persons with physical descriptions and photos, evaluate candidate matches with AI vision, and enforce mandatory Authority human verification.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="border border-slate-200 rounded-xl p-6 bg-white hover:border-[#0A223C]/40 transition-colors"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#0A223C] text-white flex items-center justify-center mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-bold text-base text-[#0A223C] mb-2">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* AI Triage & Field Operations Split Showcase */}
      <section className="py-16 bg-[#F4F7FB] border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6">
              <img
                src={featureAiImg}
                alt="AI-powered emergency incident triage and geospatial analysis"
                className="w-full h-80 object-cover rounded-xl border border-slate-200"
              />
            </div>
            <div className="lg:col-span-6 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D92D20]">
                AI-Powered Response Intelligence
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0A223C]">
                Explainable triage without single points of failure
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                ResQAI routes incident payloads and optional scene photos through an authenticated
                server-side Gemini endpoint. Scores map dynamically to administrator-configured
                Critical, High, and Medium thresholds—with transparent urgency indicators and
                geospatial recommendations.
              </p>
              <ul className="space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#067647] shrink-0 mt-1" />
                  <span>
                    Automatic fallback to deterministic keyword, casualty, and Haversine scoring
                    when offline.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#067647] shrink-0 mt-1" />
                  <span>
                    Every AI classification remains inspectable and overridable by human Authorities
                    with mandatory audit logging.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 order-2 lg:order-1 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#D92D20]">
                Emergency Response Workflow
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0A223C]">
                Coordinated handoff from SOS intake to field resolution
              </h2>
              <div className="space-y-3 pt-2">
                {[
                  {
                    step: '01',
                    title: 'Citizen SOS Intake (Online or IndexedDB Offline)',
                    text: 'GPS coordinates, category, severity, and compressed scene photo captured reliably.',
                  },
                  {
                    step: '02',
                    title: 'AI Triage & Geospatial Resource Ranking',
                    text: 'Priority score computed alongside nearest available teams, hospitals, and shelters.',
                  },
                  {
                    step: '03',
                    title: 'Authority Verification & Dispatch',
                    text: 'Command verifies incident, overrides priority if required, and assigns rescue units.',
                  },
                  {
                    step: '04',
                    title: 'Responder Execution & Live Citizen Timeline',
                    text: 'Field teams update progress (En Route → In Progress → Resolved) synced in real time.',
                  },
                ].map((row) => (
                  <div
                    key={row.step}
                    className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-4"
                  >
                    <span className="font-mono font-bold text-sm text-[#D92D20] pt-0.5">
                      {row.step}
                    </span>
                    <div>
                      <h3 className="font-display font-bold text-sm text-[#0A223C]">
                        {row.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">{row.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 order-1 lg:order-2">
              <img
                src={featureFieldImg}
                alt="Rescue responders coordinating disaster relief in the field"
                className="w-full h-96 object-cover rounded-xl border border-slate-200"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Role-Based Architecture Summary */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#D92D20] mb-2">
                Role-Protected Workspaces
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0A223C]">
                Four specialized dashboards powered by unified security rules
              </h2>
            </div>
            <Link
              to="/how-it-works"
              className="text-sm font-semibold text-[#0A223C] hover:text-[#D92D20] inline-flex items-center gap-1"
            >
              Read full workflow <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                icon: ShieldAlert,
                role: 'Citizen Dashboard',
                desc: 'Submit SOS reports online or offline, track rescue timelines, locate open shelters, and report missing persons.',
              },
              {
                icon: Activity,
                role: 'Responder Dashboard',
                desc: 'Accept assigned missions, inspect incident routes, broadcast live unit availability, and log field reports.',
              },
              {
                icon: Layers,
                role: 'Authority Command',
                desc: 'Cluster active incidents, verify alerts, dispatch teams, allocate hospitals/shelters, and review missing matches.',
              },
              {
                icon: ShieldCheck,
                role: 'Admin Governance',
                desc: 'Assign privileged roles, configure AI priority thresholds, inspect immutable audit logs, and monitor system health.',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.role} className="border border-slate-200 rounded-xl p-5 bg-white">
                  <div className="w-9 h-9 rounded-lg bg-[#F4F7FB] text-[#0A223C] flex items-center justify-center mb-3">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-bold text-base text-[#0A223C] mb-1.5">
                    {card.role}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-[#0A223C] text-white py-14">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            <Database className="w-4 h-4" />
            Cloud-Synchronized & PWA Ready
          </div>
          <h2 className="font-display font-bold text-2xl sm:text-3xl">
            Access your ResQAI Emergency Workspace
          </h2>
          <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto">
            Sign in securely with Google to route directly to your assigned Citizen, Responder,
            Authority, or Admin operations console.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to={firebaseUser ? consolePath : '/login'}
              className="px-6 py-3 rounded-lg bg-[#D92D20] text-white text-sm font-bold hover:bg-[#B42318] transition-colors"
            >
              {firebaseUser ? 'Open Workspace' : 'Sign In with Google'}
            </Link>
            <Link
              to="/preparedness"
              className="px-6 py-3 rounded-lg border border-white/25 text-white text-sm font-semibold hover:bg-white/10 transition-colors"
            >
              Preparedness Guides
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
