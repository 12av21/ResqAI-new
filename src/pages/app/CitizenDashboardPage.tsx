import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Compass,
  HeartHandshake,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { IncidentCard } from '../../components/IncidentCard';
import { SosSubmissionForm } from '../../components/SosSubmissionForm';
import { formatTimestamp } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import { formatDistance, haversineKm, recommendEvacuationRoutes } from '../../lib/geoUtils';
import { askEmergencyAssistant } from '../../lib/resqAiClient';
import {
  DISASTER_CATEGORY_LABELS,
  HAZARD_TYPE_LABELS,
  type HazardType,
  IncidentStatus,
  PriorityLevel,
} from '../../types/domain';

export const CitizenDashboardPage: React.FC = () => {
  const {
    userProfile,
    isOnline,
    userLat,
    userLon,
    myIncidents,
    offlineQueue,
    syncingQueue,
    syncOfflineQueueNow,
    removeQueuedReport,
    facilities,
    hazardReports,
    safetyContacts,
    createSafetyContact,
    removeSafetyContact,
    reportHazard,
  } = useResQ();

  const [tab, setTab] = useState<'sos' | 'reports' | 'safety' | 'assistant'>('sos');
  const [searchTerm, setSearchTerm] = useState('');

  // Family safety contact form
  const [fcName, setFcName] = useState('');
  const [fcRelation, setFcRelation] = useState('Family');
  const [fcPhone, setFcPhone] = useState('');
  const [fcEmail, setFcEmail] = useState('');

  // Blocked road / hazard report form
  const [hazType, setHazType] = useState<HazardType>('BLOCKED_ROAD');
  const [hazTitle, setHazTitle] = useState('');
  const [hazLocality, setHazLocality] = useState('');
  const [hazDesc, setHazDesc] = useState('');

  // Multilingual AI emergency assistant
  const [assistantLang, setAssistantLang] = useState('English');
  const [assistantQ, setAssistantQ] = useState('');
  const [assistantAnswer, setAssistantAnswer] = useState<string | null>(null);
  const [assistantSource, setAssistantSource] = useState<string | null>(null);
  const [assistantBusy, setAssistantBusy] = useState(false);

  const filteredIncidents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return myIncidents;
    return myIncidents.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.locality.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
    );
  }, [myIncidents, searchTerm]);

  const evacuationOptions = useMemo(
    () => recommendEvacuationRoutes(userLat, userLon, facilities, hazardReports).slice(0, 4),
    [userLat, userLon, facilities, hazardReports]
  );

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fcName.trim() || !fcPhone.trim()) return;
    await createSafetyContact({
      name: fcName,
      relation: fcRelation,
      phone: fcPhone,
      email: fcEmail,
    });
    setFcName('');
    setFcPhone('');
    setFcEmail('');
  };

  const handleReportHazard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hazTitle.trim().length < 3 || hazLocality.trim().length < 2) return;
    await reportHazard({
      hazardType: hazType,
      title: hazTitle,
      description: hazDesc || `${HAZARD_TYPE_LABELS[hazType]} reported near ${hazLocality}`,
      locality: hazLocality,
      latitude: userLat,
      longitude: userLon,
      severity: hazType === 'SAFE_ZONE' ? PriorityLevel.LOW : PriorityLevel.HIGH,
    });
    setHazTitle('');
    setHazDesc('');
  };

  const handleAskAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assistantQ.trim().length < 3) return;
    setAssistantBusy(true);
    const res = await askEmergencyAssistant({
      question: assistantQ,
      language: assistantLang,
      locality: `GPS ${userLat.toFixed(3)}, ${userLon.toFixed(3)}`,
      isOnline,
    });
    setAssistantAnswer(res.answer);
    setAssistantSource(res.source);
    setAssistantBusy(false);
  };

  const smsSafeBody = encodeURIComponent(
    `ResQAI Safety Update from ${userProfile?.displayName || 'Me'}: Current GPS ${userLat.toFixed(5)}, ${userLon.toFixed(5)}. Please check in.`
  );

  return (
    <AppShell
      title="Citizen Emergency Workspace"
      subtitle="Submit SOS reports (online or offline), track rescue timelines, and manage family safety"
    >
      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">My Server SOS Reports</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {myIncidents.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active Rescues</p>
          <p className="font-display font-bold text-2xl text-[#D92D20] mt-1 tabular-nums">
            {
              myIncidents.filter(
                (i) =>
                  i.status !== IncidentStatus.RESOLVED &&
                  i.status !== IncidentStatus.REJECTED &&
                  i.status !== IncidentStatus.MERGED_DUPLICATE
              ).length
            }
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Offline IndexedDB Queue</p>
          <p className="font-display font-bold text-2xl text-[#B54708] mt-1 tabular-nums">
            {offlineQueue.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Family Safety Contacts</p>
          <p className="font-display font-bold text-2xl text-[#067647] mt-1 tabular-nums">
            {safetyContacts.length}
          </p>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-slate-200 pb-3">
        {[
          { id: 'sos', label: 'Report SOS & Local Queue' },
          { id: 'reports', label: `My SOS Reports (${myIncidents.length})` },
          { id: 'safety', label: 'Family Contacts, Shelters & Roads' },
          { id: 'assistant', label: 'AI Safety Assistant' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              tab === item.id
                ? 'bg-[#0A223C] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'sos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <SosSubmissionForm onSubmitted={() => setTab('reports')} />
          </div>

          <div className="lg:col-span-4 space-y-5">
            {/* Offline IndexedDB Queue Panel */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm text-[#0A223C] flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-[#B54708]" />
                  Local Offline Queue ({offlineQueue.length})
                </h3>
                {isOnline && offlineQueue.length > 0 && (
                  <button
                    type="button"
                    disabled={syncingQueue}
                    onClick={() => void syncOfflineQueueNow()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A223C] hover:underline cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                    Sync
                  </button>
                )}
              </div>

              {offlineQueue.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No pending offline reports. Any SOS saved without internet stays safe here until
                  synced.
                </p>
              ) : (
                <div className="space-y-3">
                  {offlineQueue.map((item) => (
                    <div
                      key={item.idempotencyKey}
                      className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-[#0A223C]">{item.title}</p>
                        <button
                          type="button"
                          onClick={() => void removeQueuedReport(item.idempotencyKey)}
                          className="text-slate-400 hover:text-[#D92D20] cursor-pointer"
                          aria-label="Delete queued SOS"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {DISASTER_CATEGORY_LABELS[item.category]} · {item.locality}
                      </p>
                      <p className="text-[11px] font-semibold text-[#B54708]">
                        Status: {item.syncStatus} (Retries: {item.retryCount})
                      </p>
                      {item.lastError && (
                        <p className="text-[11px] text-[#B42318] break-words">{item.lastError}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Nearest Safe Evacuation Corridors */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-[#0A223C] flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-[#067647]" />
                  Safe Shelters & Routes
                </h3>
                <Link to="/map" className="text-xs font-semibold text-[#D92D20] hover:underline">
                  Live Map
                </Link>
              </div>
              {evacuationOptions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No open shelters or hospitals registered nearby yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {evacuationOptions.map((opt) => (
                    <div
                      key={opt.destinationId}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0A223C]">
                          {opt.destinationName}
                        </span>
                        <span className="text-[11px] font-mono text-slate-600">
                          {formatDistance(opt.distanceKm)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {opt.destinationType}
                        {opt.availableUnits !== null ? ` · ${opt.availableUnits} spaces` : ''} · ~
                        {opt.etaMinutes} min
                      </p>
                      <p
                        className={`text-[11px] font-semibold ${
                          opt.corridorStatus === 'CLEAR' ? 'text-[#067647]' : 'text-[#B54708]'
                        }`}
                      >
                        {opt.corridorNote}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter my reports by title, category, or locality..."
              className="w-full sm:w-80 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            />
            <Link
              to="/volunteers"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52]"
            >
              <HeartHandshake className="w-4 h-4" />
              Volunteer Network
            </Link>
          </div>

          {filteredIncidents.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-display font-bold text-base text-[#0A223C]">
                No SOS Reports Found
              </p>
              <p className="text-xs text-slate-500">
                Submit a distress report from the SOS tab whenever assistance is needed.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredIncidents.map((inc) => (
                <IncidentCard
                  key={inc.id}
                  incident={inc}
                  distanceKm={haversineKm(userLat, userLon, inc.latitude, inc.longitude)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'safety' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Family Safety Contacts */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display font-bold text-lg text-[#0A223C] flex items-center gap-2">
                <Phone className="w-5 h-5 text-[#D92D20]" />
                Family Safety Contacts
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Private to your account. Quickly message contacts with your live GPS coordinates.
              </p>
            </div>

            <form onSubmit={(e) => void handleAddContact(e)} className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={fcName}
                onChange={(e) => setFcName(e.target.value)}
                placeholder="Contact Name *"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="text"
                value={fcRelation}
                onChange={(e) => setFcRelation(e.target.value)}
                placeholder="Relation (e.g. Spouse)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="tel"
                required
                value={fcPhone}
                onChange={(e) => setFcPhone(e.target.value)}
                placeholder="Phone Number *"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="email"
                value={fcEmail}
                onChange={(e) => setFcEmail(e.target.value)}
                placeholder="Email (optional)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Save Family Contact
              </button>
            </form>

            <div className="space-y-2.5">
              {safetyContacts.length === 0 ? (
                <p className="text-xs text-slate-500">No family safety contacts saved yet.</p>
              ) : (
                safetyContacts.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#0A223C]">
                        {c.name} · <span className="font-normal text-slate-500">{c.relation}</span>
                      </p>
                      <p className="text-[11px] text-slate-600">{c.phone}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`sms:${c.phone}?body=${smsSafeBody}`}
                        className="px-2.5 py-1 rounded bg-[#067647] text-white text-[11px] font-semibold hover:opacity-90"
                      >
                        SMS Check-In
                      </a>
                      <button
                        type="button"
                        onClick={() => void removeSafetyContact(c.id)}
                        className="text-slate-400 hover:text-[#D92D20] cursor-pointer"
                        aria-label="Remove contact"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Blocked Roads & Hazard Reporting */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display font-bold text-lg text-[#0A223C] flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#B54708]" />
                Report Blocked Roads & Flood Zones
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Warn nearby citizens and responders of impassable corridors or mark safe zones on the
                live map.
              </p>
            </div>

            <form onSubmit={(e) => void handleReportHazard(e)} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={hazType}
                  onChange={(e) => setHazType(e.target.value as HazardType)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {Object.entries(HAZARD_TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={hazLocality}
                  onChange={(e) => setHazLocality(e.target.value)}
                  placeholder="Locality / Street *"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <input
                type="text"
                required
                value={hazTitle}
                onChange={(e) => setHazTitle(e.target.value)}
                placeholder="Hazard summary (e.g., Oak Bridge submerged under 4ft water) *"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <textarea
                rows={2}
                value={hazDesc}
                onChange={(e) => setHazDesc(e.target.value)}
                placeholder="Access notes or safe detour directions..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B54708] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                Publish Map Hazard Notice
              </button>
            </form>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {hazardReports.slice(0, 8).map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[#0A223C]">
                      [{HAZARD_TYPE_LABELS[h.hazardType]}] {h.title}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {h.locality} · {formatTimestamp(h.createdAt)}
                    </p>
                  </div>
                  {h.verifiedByAuthority && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#067647]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'assistant' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg text-[#0A223C] flex items-center gap-2">
                <Brain className="w-5 h-5 text-[#D92D20]" />
                Multilingual AI Emergency Assistant
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Ask preparedness or immediate safety questions in your language. AI guidance never
                replaces official authority orders.
              </p>
            </div>
            <select
              value={assistantLang}
              onChange={(e) => setAssistantLang(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
            >
              {['English', 'Hindi', 'Spanish', 'French', 'Arabic'].map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={(e) => void handleAskAssistant(e)} className="flex gap-2">
            <input
              type="text"
              value={assistantQ}
              onChange={(e) => setAssistantQ(e.target.value)}
              placeholder="Ask e.g., What should I do if gas smells strong after an earthquake?"
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
            />
            <button
              type="submit"
              disabled={assistantBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              {assistantBusy ? 'Thinking...' : 'Ask'}
            </button>
          </form>

          {assistantAnswer && (
            <div className="p-4 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Response ({assistantSource})
              </p>
              <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 leading-relaxed">
                {assistantAnswer}
              </pre>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
};
