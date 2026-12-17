import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Brain,
  Database,
  Download,
  FileText,
  MapPin,
  Radio,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { IncidentCard } from '../../components/IncidentCard';
import { TeamAvailabilityLabel } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import { haversineKm } from '../../lib/geoUtils';
import { exportIncidentsCsv, exportOperationalPdfSummary } from '../../lib/reportExport';
import { predictDisasterRiskZones } from '../../lib/resqAiClient';
import {
  DISASTER_CATEGORY_LABELS,
  DisasterCategory,
  FacilityType,
  IncidentStatus,
  MissingStatus,
  PriorityLevel,
  type RiskZoneEstimate,
  TeamAvailability,
} from '../../types/domain';

export const AuthorityDashboardPage: React.FC = () => {
  const {
    isOnline,
    userLat,
    userLon,
    allIncidents,
    rescueTeams,
    facilities,
    missingPersons,
    hazardReports,
    broadcasts,
    supplyRequests,
    seedRegionalInfrastructure,
    sendBroadcast,
    setHazardStatus,
    setSupplyStatus,
  } = useResQ();

  const [tab, setTab] = useState<'overview' | 'analytics' | 'broadcasts' | 'logistics'>('overview');

  // Multi-filter state
  const [searchQ, setSearchQ] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [priFilter, setPriFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [localityFilter, setLocalityFilter] = useState<string>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');

  // AI Risk Prediction state
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskDisclaimer, setRiskDisclaimer] = useState<string | null>(null);
  const [riskZones, setRiskZones] = useState<RiskZoneEstimate[]>([]);
  const [riskSource, setRiskSource] = useState<string | null>(null);

  // Broadcast form
  const [bcTitle, setBcTitle] = useState('');
  const [bcMsg, setBcMsg] = useState('');
  const [bcLocality, setBcLocality] = useState('All Districts');
  const [bcSeverity, setBcSeverity] = useState<'CRITICAL' | 'WARNING' | 'ADVISORY'>('WARNING');
  const [bcLang, setBcLang] = useState('English');
  const [confirmCriticalBc, setConfirmCriticalBc] = useState(false);

  const localities = useMemo(
    () =>
      Array.from(
        new Set(allIncidents.map((i) => i.locality).filter((l) => l.trim().length > 0))
      ).sort(),
    [allIncidents]
  );

  const filteredIncidents = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return allIncidents.filter((inc) => {
      if (catFilter !== 'ALL' && inc.category !== catFilter) return false;
      if (priFilter !== 'ALL' && inc.priorityLevel !== priFilter) return false;
      if (statusFilter !== 'ALL' && inc.status !== statusFilter) return false;
      if (localityFilter !== 'ALL' && inc.locality !== localityFilter) return false;
      if (teamFilter !== 'ALL' && (inc.assignedTeamId || 'UNASSIGNED') !== teamFilter) {
        return false;
      }
      if (
        q &&
        !inc.title.toLowerCase().includes(q) &&
        !inc.locality.toLowerCase().includes(q) &&
        !inc.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allIncidents, catFilter, localityFilter, priFilter, searchQ, statusFilter, teamFilter]);

  const criticalActive = allIncidents.filter(
    (i) =>
      i.priorityLevel === PriorityLevel.CRITICAL &&
      i.status !== IncidentStatus.RESOLVED &&
      i.status !== IncidentStatus.MERGED_DUPLICATE
  );
  const pendingVerification = allIncidents.filter(
    (i) => i.status === IncidentStatus.SUBMITTED && !i.verifiedByAuthority
  );
  const activeOps = allIncidents.filter(
    (i) =>
      i.status === IncidentStatus.DISPATCHED ||
      i.status === IncidentStatus.EN_ROUTE ||
      i.status === IncidentStatus.RESCUE_IN_PROGRESS
  );
  const availableTeams = rescueTeams.filter(
    (t) => t.availabilityStatus === TeamAvailability.AVAILABLE
  );

  const hospitalBeds = facilities
    .filter((f) => f.facilityType === FacilityType.HOSPITAL)
    .reduce((acc, f) => acc + f.availableUnits, 0);
  const shelterSpaces = facilities
    .filter((f) => f.facilityType === FacilityType.SHELTER)
    .reduce((acc, f) => acc + f.availableUnits, 0);

  const priorityCounts = useMemo(
    () => ({
      CRITICAL: allIncidents.filter((i) => i.priorityLevel === PriorityLevel.CRITICAL).length,
      HIGH: allIncidents.filter((i) => i.priorityLevel === PriorityLevel.HIGH).length,
      MEDIUM: allIncidents.filter((i) => i.priorityLevel === PriorityLevel.MEDIUM).length,
      LOW: allIncidents.filter((i) => i.priorityLevel === PriorityLevel.LOW).length,
    }),
    [allIncidents]
  );

  const categoryCounts = useMemo(() => {
    const map = new Map<DisasterCategory, number>();
    for (const c of Object.values(DisasterCategory)) map.set(c, 0);
    for (const inc of allIncidents) {
      map.set(inc.category, (map.get(inc.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).filter(([, count]) => count > 0);
  }, [allIncidents]);

  const handleRunRiskPrediction = async () => {
    setRiskLoading(true);
    const result = await predictDisasterRiskZones({
      incidents: allIncidents,
      hazards: hazardReports,
      isOnline,
    });
    setRiskDisclaimer(result.disclaimer);
    setRiskZones(result.zones);
    setRiskSource(result.source);
    setRiskLoading(false);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bcTitle.trim().length < 3 || bcMsg.trim().length < 5) return;
    if (bcSeverity === 'CRITICAL' && !confirmCriticalBc) {
      setConfirmCriticalBc(true);
      return;
    }
    await sendBroadcast({
      title: bcTitle,
      message: bcMsg,
      targetLocality: bcLocality,
      severity: bcSeverity,
      language: bcLang,
    });
    setBcTitle('');
    setBcMsg('');
    setConfirmCriticalBc(false);
  };

  return (
    <AppShell
      title="Authority Command Centre"
      subtitle="Monitor regional incidents, AI risk zones, rescue dispatches, hospital capacity, and broadcasts"
    >
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Total Incidents</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {allIncidents.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Critical Active</p>
          <p className="font-display font-bold text-2xl text-[#D92D20] mt-1 tabular-nums">
            {criticalActive.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Pending Verify</p>
          <p className="font-display font-bold text-2xl text-[#B54708] mt-1 tabular-nums">
            {pendingVerification.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Active Ops / Teams</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {activeOps.length} / {availableTeams.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Hospital Beds</p>
          <p className="font-display font-bold text-2xl text-[#067647] mt-1 tabular-nums">
            {hospitalBeds}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Shelter Spaces</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {shelterSpaces}
          </p>
        </div>
      </div>

      {/* Infrastructure Setup Banner if empty */}
      {(facilities.length === 0 || rescueTeams.length === 0) && (
        <div className="mb-6 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs text-[#1D4ED8]">
            <Database className="w-5 h-5 shrink-0" />
            <span>
              Regional infrastructure is empty. Seed initial Trauma Hospitals, Shelters, and Rescue
              Units around your command coordinates.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void seedRegionalInfrastructure()}
            className="px-4 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
          >
            Initialize Regional Infrastructure
          </button>
        </div>
      )}

      {/* Command Tabs & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'overview', label: 'Incident Command & AI Risk' },
            { id: 'analytics', label: 'Analytics & Reports' },
            { id: 'broadcasts', label: `Emergency Broadcasts (${broadcasts.length})` },
            { id: 'logistics', label: `Hazards & Supply Queue (${supplyRequests.length})` },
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

        <div className="flex flex-wrap gap-2">
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D92D20] text-white text-xs font-semibold hover:bg-[#B42318]"
          >
            <MapPin className="w-3.5 h-3.5" />
            Clustered Map
          </Link>
          <button
            type="button"
            onClick={() => exportIncidentsCsv(filteredIncidents)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0A223C] hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportOperationalPdfSummary({
                incidents: filteredIncidents,
                facilities,
                teams: rescueTeams,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0A223C] hover:bg-slate-50 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF Brief
          </button>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          {/* AI Disaster Risk Prediction Panel */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
                  <Brain className="w-4 h-4 text-[#D92D20]" />
                  AI Disaster Risk Zone Prediction
                </h2>
                <p className="text-xs text-slate-600">
                  Evaluates historical SOS density and active road/flood hazards across districts.
                </p>
              </div>
              <button
                type="button"
                disabled={riskLoading}
                onClick={() => void handleRunRiskPrediction()}
                className="px-4 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
              >
                {riskLoading ? 'Analyzing Zones...' : 'Generate AI Risk Estimate'}
              </button>
            </div>

            {riskDisclaimer && (
              <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] text-xs text-[#B54708] font-medium">
                <strong>[{riskSource}]</strong> {riskDisclaimer}
              </div>
            )}

            {riskZones.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {riskZones.map((z, idx) => (
                  <div key={`${z.locality}-${idx}`} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0A223C]">{z.locality}</span>
                      <span className="text-[11px] font-bold text-[#D92D20]">
                        {z.riskLevel} · {z.hazardType}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{z.rationale}</p>
                    <p className="text-[11px] font-semibold text-[#067647]">{z.earlyWarningAction}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Responder Availability & Missing-Person Verification Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-[#0A223C]">
                  Rescue Team Readiness ({rescueTeams.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  {availableTeams.length} available for immediate dispatch
                </span>
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {rescueTeams.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0A223C]">{t.teamName}</p>
                      <p className="text-[11px] text-slate-500">
                        {t.capabilities.join(', ')} · {t.contactChannel}
                      </p>
                    </div>
                    <TeamAvailabilityLabel status={t.availabilityStatus} />
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-[#0A223C]">
                  Missing-Person Verification Queue
                </h3>
                <Link
                  to="/missing"
                  className="text-xs font-semibold text-[#D92D20] hover:underline"
                >
                  Open Reunification Registry
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Missing</p>
                  <p className="font-display font-bold text-lg text-[#0A223C] tabular-nums">
                    {missingPersons.filter((m) => m.status === MissingStatus.MISSING).length}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89]">
                  <p className="text-[#B54708]">AI Candidate</p>
                  <p className="font-display font-bold text-lg text-[#B54708] tabular-nums">
                    {missingPersons.filter((m) => m.status === MissingStatus.CANDIDATE_FOUND).length}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6]">
                  <p className="text-[#067647]">Verified</p>
                  <p className="font-display font-bold text-lg text-[#067647] tabular-nums">
                    {missingPersons.filter((m) => m.status === MissingStatus.VERIFIED_FOUND).length}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-600">
                AI sighting matches remain unconfirmed until human Authority verification is logged.
              </p>
            </div>
          </div>

          {/* Multi-Filter Incident Explorer */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search title / notes..."
                className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Categories</option>
                {Object.values(DisasterCategory).map((c) => (
                  <option key={c} value={c}>
                    {DISASTER_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <select
                value={priFilter}
                onChange={(e) => setPriFilter(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Priorities</option>
                {Object.values(PriorityLevel).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Statuses</option>
                {Object.values(IncidentStatus).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={localityFilter}
                onChange={(e) => setLocalityFilter(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Districts</option>
                {localities.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>Showing {filteredIncidents.length} matching incident(s)</span>
              <select
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">Any Rescue Team</option>
                <option value="UNASSIGNED">Unassigned Only</option>
                {rescueTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.teamName}
                  </option>
                ))}
              </select>
            </div>

            {filteredIncidents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No incidents match the active filters.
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
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#D92D20]" />
              Priority Distribution
            </h2>
            {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as PriorityLevel[]).map((level) => {
              const count = priorityCounts[level];
              const pct = allIncidents.length > 0 ? Math.round((count / allIncidents.length) * 100) : 0;
              const barColor =
                level === 'CRITICAL'
                  ? 'bg-[#D92D20]'
                  : level === 'HIGH'
                    ? 'bg-[#F79009]'
                    : level === 'MEDIUM'
                      ? 'bg-[#2563EB]'
                      : 'bg-[#067647]';
              return (
                <div key={level} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold text-slate-700 tabular-nums">
                    <span>{level}</span>
                    <span>
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-base text-[#0A223C]">
              Category & Resolution Summary
            </h2>
            {categoryCounts.length === 0 ? (
              <p className="text-xs text-slate-500">No incident categories recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {categoryCounts.map(([cat, cnt]) => (
                  <div key={cat} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                    <span className="font-semibold text-slate-700">
                      {DISASTER_CATEGORY_LABELS[cat]}
                    </span>
                    <span className="font-mono font-bold text-[#0A223C] tabular-nums">{cnt}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="pt-2 grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Completion Rate</p>
                <p className="font-display font-bold text-lg text-[#067647] tabular-nums">
                  {allIncidents.length > 0
                    ? `${Math.round(
                        (allIncidents.filter((i) => i.status === IncidentStatus.RESOLVED).length /
                          allIncidents.length) *
                          100
                      )}%`
                    : '0%'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Total People Affected</p>
                <p className="font-display font-bold text-lg text-[#0A223C] tabular-nums">
                  {allIncidents.reduce((s, i) => s + i.affectedPeople, 0)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'broadcasts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#0A223C] flex items-center gap-2">
              <Radio className="w-5 h-5 text-[#D92D20]" />
              Transmit Regional Broadcast
            </h2>
            <form onSubmit={(e) => void handleSendBroadcast(e)} className="space-y-3">
              <input
                type="text"
                required
                value={bcTitle}
                onChange={(e) => setBcTitle(e.target.value)}
                placeholder="Alert Headline (e.g., Immediate Flood Evacuation Order)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={bcSeverity}
                  onChange={(e) => setBcSeverity(e.target.value as typeof bcSeverity)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="WARNING">WARNING</option>
                  <option value="ADVISORY">ADVISORY</option>
                </select>
                <input
                  type="text"
                  value={bcLocality}
                  onChange={(e) => setBcLocality(e.target.value)}
                  placeholder="District"
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={bcLang}
                  onChange={(e) => setBcLang(e.target.value)}
                  placeholder="Language"
                  className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <textarea
                rows={4}
                required
                value={bcMsg}
                onChange={(e) => setBcMsg(e.target.value)}
                placeholder="Official instructions, shelter assembly addresses, and evacuation routes..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              {confirmCriticalBc && (
                <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318] space-y-1">
                  <p className="font-bold">
                    Confirm Critical Siren Broadcast to {bcLocality}?
                  </p>
                  <p>Click "Confirm Critical Broadcast" below to transmit immediately.</p>
                </div>
              )}
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#D92D20] text-white text-xs font-bold hover:bg-[#B42318] cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {confirmCriticalBc ? 'Confirm Critical Broadcast' : 'Broadcast Live Alert'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="font-display font-bold text-base text-[#0A223C]">
              Active Broadcast Log
            </h3>
            {broadcasts.length === 0 ? (
              <p className="text-xs text-slate-500">No broadcasts published yet.</p>
            ) : (
              broadcasts.map((b) => (
                <div key={b.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0A223C]">{b.title}</span>
                    <span className="text-[11px] font-bold text-[#D92D20]">
                      {b.severity} · {b.targetLocality} ({b.language})
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{b.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'logistics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B54708]" />
              Citizen Road & Flood Hazard Reports
            </h3>
            {hazardReports.length === 0 ? (
              <p className="text-xs text-slate-500">No road or flood hazard notices reported.</p>
            ) : (
              hazardReports.map((h) => (
                <div key={h.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0A223C]">
                      {h.hazardType}: {h.title}
                    </p>
                    <p className="text-[11px] text-slate-600">{h.locality}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void setHazardStatus(h.id, !h.verifiedByAuthority, h.active)}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-[#0A223C] cursor-pointer"
                  >
                    {h.verifiedByAuthority ? 'Verified' : 'Verify'}
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#D92D20]" />
              Supply & Equipment Requests
            </h3>
            {supplyRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No pending equipment requests.</p>
            ) : (
              supplyRequests.map((req) => (
                <div key={req.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0A223C]">
                      {req.itemName} ({req.quantity} {req.unit})
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {req.requesterName} · {req.locality} · {req.urgency}
                    </p>
                  </div>
                  <select
                    value={req.status}
                    onChange={(e) =>
                      void setSupplyStatus(req.id, e.target.value as typeof req.status)
                    }
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                  >
                    <option value="REQUESTED">REQUESTED</option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="DISPATCHED">DISPATCHED</option>
                    <option value="DELIVERED">DELIVERED</option>
                  </select>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
};
