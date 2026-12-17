import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  LocateFixed,
  Navigation,
  PackagePlus,
  Radio,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { IncidentCard } from '../../components/IncidentCard';
import { TeamAvailabilityLabel } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import { formatDistance, haversineKm } from '../../lib/geoUtils';
import {
  IncidentStatus,
  PriorityLevel,
  SUPPLY_RESOURCE_LABELS,
  type SupplyResourceType,
  TeamAvailability,
} from '../../types/domain';

export const ResponderDashboardPage: React.FC = () => {
  const {
    userProfile,
    userLat,
    userLon,
    detectCurrentLocation,
    assignedIncidents,
    rescueTeams,
    supplyRequests,
    updateTeamStatus,
    updateMissionStatus,
    requestSupplies,
    submitSosReport,
    showToast,
  } = useResQ();

  const [tab, setTab] = useState<'active' | 'history' | 'logistics'>('active');
  const [missionNotes, setMissionNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmResolveId, setConfirmResolveId] = useState<string | null>(null);
  const [confirmResponderSos, setConfirmResponderSos] = useState(false);

  // Supply request form
  const [resType, setResType] = useState<SupplyResourceType>('MEDICAL_EQUIPMENT');
  const [itemName, setItemName] = useState('');
  const [qty, setQty] = useState(5);
  const [unit, setUnit] = useState('kits');
  const [locality, setLocality] = useState('');
  const [urgency, setUrgency] = useState<PriorityLevel>(PriorityLevel.HIGH);

  const myTeams = useMemo(
    () =>
      rescueTeams.filter(
        (t) => t.leaderUid === userProfile?.userId || userProfile?.role === 'ADMIN'
      ),
    [rescueTeams, userProfile]
  );
  const primaryTeam = myTeams[0] ?? null;

  const activeMissions = useMemo(
    () =>
      assignedIncidents.filter(
        (i) =>
          i.status !== IncidentStatus.RESOLVED &&
          i.status !== IncidentStatus.REJECTED &&
          i.status !== IncidentStatus.MERGED_DUPLICATE
      ),
    [assignedIncidents]
  );

  const completedMissions = useMemo(
    () => assignedIncidents.filter((i) => i.status === IncidentStatus.RESOLVED),
    [assignedIncidents]
  );

  const handleUnitUpdate = async (availability: TeamAvailability) => {
    if (!primaryTeam) {
      showToast('No rescue team record linked to your UID yet. Ask Authority/Admin to assign.', 'warning');
      return;
    }
    await detectCurrentLocation();
    await updateTeamStatus(primaryTeam.id, availability, userLat, userLon);
  };

  const handleSafetyCheckIn = async () => {
    if (primaryTeam) {
      await updateTeamStatus(primaryTeam.id, primaryTeam.availabilityStatus, userLat, userLon);
    }
    showToast(`Safety check-in recorded at GPS ${userLat.toFixed(4)}, ${userLon.toFixed(4)}.`, 'success');
  };

  const handleResponderSos = async () => {
    await detectCurrentLocation();
    await submitSosReport({
      title: `RESPONDER SOS DISTRESS: ${primaryTeam?.teamName || userProfile?.displayName}`,
      category: 'OTHER' as import('../../types/domain').DisasterCategory,
      description: `Field responder ${userProfile?.displayName} triggered emergency distress beacon at ${userLat.toFixed(5)}, ${userLon.toFixed(5)}. Backup required immediately.`,
      severityInfo: 'RESPONDER DOWN / EMERGENCY BACKUP NEEDED',
      affectedPeople: primaryTeam?.memberCount ?? 2,
      locality: primaryTeam?.teamName || 'Field Sector',
      address: `GPS ${userLat.toFixed(5)}, ${userLon.toFixed(5)}`,
      contactInfo: primaryTeam?.contactChannel || userProfile?.email || 'Responder Radio',
      latitude: userLat,
      longitude: userLon,
    });
  };

  const advanceMission = async (
    inc: (typeof assignedIncidents)[number],
    nextStatus: IncidentStatus,
    defaultReport: string
  ) => {
    setBusyId(inc.id);
    try {
      const note = missionNotes[inc.id]?.trim() || defaultReport;
      await updateMissionStatus({
        incident: inc,
        newStatus: nextStatus,
        rescueReport: note,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSupplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !locality.trim()) return;
    await requestSupplies({
      resourceType: resType,
      itemName,
      quantity: qty,
      unit,
      locality,
      urgency,
      notes: `Requested by field unit ${primaryTeam?.teamName || userProfile?.displayName}`,
    });
    setItemName('');
  };

  return (
    <AppShell
      title="Responder Field Workspace"
      subtitle="Manage live rescue dispatches, GPS unit telemetry, safety check-ins, and equipment requests"
    >
      {/* Unit Telemetry & Safety Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <Radio className="w-5 h-5 text-[#D92D20]" />
            <h2 className="font-display font-bold text-lg text-[#0A223C]">
              {primaryTeam ? primaryTeam.teamName : 'Unassigned Field Operator'}
            </h2>
            {primaryTeam && <TeamAvailabilityLabel status={primaryTeam.availabilityStatus} />}
          </div>
          <p className="text-xs text-slate-600">
            {primaryTeam
              ? `Channel: ${primaryTeam.contactChannel} · Members: ${primaryTeam.memberCount} · Skills: ${primaryTeam.capabilities.join(', ')}`
              : 'Ask Command to register your rescue team with your account UID to broadcast telemetry.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {primaryTeam && (
            <>
              <button
                type="button"
                onClick={() => void handleUnitUpdate(TeamAvailability.AVAILABLE)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#067647] hover:bg-[#ECFDF3] cursor-pointer"
              >
                Set Available
              </button>
              <button
                type="button"
                onClick={() => void handleUnitUpdate(TeamAvailability.DEPLOYED)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#B54708] hover:bg-[#FFFAEB] cursor-pointer"
              >
                Set Deployed
              </button>
              <button
                type="button"
                onClick={() => void handleUnitUpdate(TeamAvailability.OFF_DUTY)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Off Duty
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleSafetyCheckIn()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            Safety Check-In
          </button>
          <button
            type="button"
            onClick={() => {
              if (!confirmResponderSos) {
                setConfirmResponderSos(true);
                return;
              }
              setConfirmResponderSos(false);
              void handleResponderSos();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D92D20] text-white text-xs font-bold hover:bg-[#B42318] cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {confirmResponderSos ? 'Confirm Responder SOS Beacon' : 'Responder SOS'}
          </button>
          {confirmResponderSos && (
            <button
              type="button"
              onClick={() => setConfirmResponderSos(false)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Active Assigned Missions</p>
          <p className="font-display font-bold text-2xl text-[#D92D20] mt-1 tabular-nums">
            {activeMissions.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Completed Rescues</p>
          <p className="font-display font-bold text-2xl text-[#067647] mt-1 tabular-nums">
            {completedMissions.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Live GPS Coordinates</p>
          <p className="font-mono font-bold text-sm text-[#0A223C] mt-2 tabular-nums">
            {userLat.toFixed(4)}, {userLon.toFixed(4)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Open Supply Requests</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {supplyRequests.filter((s) => s.status !== 'DELIVERED').length}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-slate-200 pb-3">
        {[
          { id: 'active', label: `Assigned Missions (${activeMissions.length})` },
          { id: 'history', label: `Mission History (${completedMissions.length})` },
          { id: 'logistics', label: 'Equipment & Supply Requests' },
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

      {tab === 'active' && (
        <div className="space-y-4">
          {activeMissions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <Activity className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-display font-bold text-base text-[#0A223C]">
                No Active Missions Assigned
              </p>
              <p className="text-xs text-slate-500">
                Keep your availability set to Available so Authority Command can dispatch nearby
                SOS missions.
              </p>
            </div>
          ) : (
            activeMissions.map((inc) => {
              const distKm = haversineKm(userLat, userLon, inc.latitude, inc.longitude);
              const isDispatched = inc.status === IncidentStatus.DISPATCHED;
              const isEnRoute = inc.status === IncidentStatus.EN_ROUTE;
              const isInProgress = inc.status === IncidentStatus.RESCUE_IN_PROGRESS;
              return (
                <div
                  key={inc.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#D92D20]">
                        {inc.priorityLevel} · Score {inc.priorityScore}/100 · {formatDistance(distKm)}{' '}
                        away
                      </p>
                      <h3 className="font-display font-bold text-lg text-[#0A223C]">
                        {inc.title}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {inc.address}, {inc.locality} · Affected: {inc.affectedPeople} · Reporter
                        Contact: {inc.contactInfo}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={`/map?focus=${inc.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0A223C] hover:bg-slate-50"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Map Route
                      </Link>
                      <Link
                        to={`/incidents/${inc.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52]"
                      >
                        Full Details
                      </Link>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    {inc.aiSummary || inc.description}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <input
                      type="text"
                      value={missionNotes[inc.id] ?? ''}
                      onChange={(e) =>
                        setMissionNotes((prev) => ({ ...prev, [inc.id]: e.target.value }))
                      }
                      placeholder="Log field progress, evacuation headcount, or access barrier notes..."
                      className="md:col-span-6 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                    <div className="md:col-span-6 flex flex-wrap gap-2">
                      {isDispatched && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === inc.id}
                            onClick={() =>
                              void advanceMission(
                                inc,
                                IncidentStatus.EN_ROUTE,
                                'Mission accepted; unit en route to scene.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Accept & En Route
                          </button>
                          <button
                            type="button"
                            disabled={busyId === inc.id}
                            onClick={() =>
                              void advanceMission(
                                inc,
                                IncidentStatus.EN_ROUTE,
                                'DECLINED / ESCALATED: Unit unable to reach corridor; command reassignment requested.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#FECDCA] text-[#B42318] text-xs font-semibold hover:bg-[#FEF3F2] cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Flag Reassignment
                          </button>
                        </>
                      )}
                      {(isDispatched || isEnRoute) && (
                        <button
                          type="button"
                          disabled={busyId === inc.id}
                          onClick={() =>
                            void advanceMission(
                              inc,
                              IncidentStatus.RESCUE_IN_PROGRESS,
                              'Arrived on scene; active rescue underway.'
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B54708] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Rescue In Progress
                        </button>
                      )}
                      {(isEnRoute || isInProgress || isDispatched) && (
                        confirmResolveId === inc.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === inc.id}
                              onClick={() => {
                                setConfirmResolveId(null);
                                void advanceMission(
                                  inc,
                                  IncidentStatus.RESOLVED,
                                  'All survivors stabilized and evacuated; mission resolved.'
                                );
                              }}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#067647] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              Confirm Resolve
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmResolveId(null)}
                              className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === inc.id}
                            onClick={() => setConfirmResolveId(inc.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#067647] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Complete & Resolve
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {completedMissions.length === 0 ? (
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              No resolved rescue missions yet.
            </div>
          ) : (
            completedMissions.map((inc) => (
              <IncidentCard
                key={inc.id}
                incident={inc}
                distanceKm={haversineKm(userLat, userLon, inc.latitude, inc.longitude)}
              />
            ))
          )}
        </div>
      )}

      {tab === 'logistics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#0A223C] flex items-center gap-2">
              <PackagePlus className="w-5 h-5 text-[#D92D20]" />
              Request Field Equipment & Supplies
            </h2>
            <form onSubmit={(e) => void handleSupplySubmit(e)} className="space-y-3">
              <select
                value={resType}
                onChange={(e) => setResType(e.target.value as SupplyResourceType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                {Object.entries(SUPPLY_RESOURCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Item name (e.g., Trauma Kits, Swiftwater Raft)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs tabular-nums"
                />
                <input
                  type="text"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Unit (kits, liters)"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="Delivery Locality *"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as PriorityLevel)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {Object.values(PriorityLevel).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
              >
                Submit Supply Request
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display font-bold text-base text-[#0A223C]">
              Regional Supply & Equipment Queue
            </h3>
            {supplyRequests.length === 0 ? (
              <p className="text-xs text-slate-500">No supply requests recorded.</p>
            ) : (
              <div className="space-y-2.5">
                {supplyRequests.slice(0, 15).map((req) => (
                  <div
                    key={req.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#0A223C]">
                        {req.itemName} · {req.quantity} {req.unit}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {SUPPLY_RESOURCE_LABELS[req.resourceType]} · {req.locality} · Urgency:{' '}
                        {req.urgency}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[11px] font-bold text-[#0A223C]">
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
};
