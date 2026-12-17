import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  Building2,
  CheckCircle2,
  Clock,
  GitMerge,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import {
  formatTimestamp,
  IncidentStatusLabel,
  PriorityLabel,
} from '../../components/StatusChips';
import { getRoleDashboardPath, useResQ } from '../../context/ResQContext';
import {
  estimateEtaMinutes,
  formatDistance,
  haversineKm,
  rankFacilities,
  rankRescueTeams,
} from '../../lib/geoUtils';
import { base64ToDataUrl } from '../../lib/imageUtils';
import { observeIncidentUpdates } from '../../lib/resqRepository';
import {
  DISASTER_CATEGORY_LABELS,
  FacilityType,
  IncidentStatus,
  type IncidentUpdate,
  PriorityLevel,
  UserRole,
} from '../../types/domain';

export const IncidentDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const {
    firebaseUser,
    userProfile,
    effectiveRole,
    myIncidents,
    assignedIncidents,
    allIncidents,
    rescueTeams,
    facilities,
    userLat,
    userLon,
    verifyAndDispatch,
    updateMissionStatus,
    updateCitizenIncident,
  } = useResQ();

  const incident = useMemo(() => {
    const pools = [allIncidents, assignedIncidents, myIncidents];
    for (const pool of pools) {
      const found = pool.find((inc) => inc.id === id);
      if (found) return found;
    }
    return null;
  }, [allIncidents, assignedIncidents, id, myIncidents]);

  const [updates, setUpdates] = useState<IncidentUpdate[]>([]);
  const isCommand =
    userProfile?.role === UserRole.AUTHORITY || userProfile?.role === UserRole.ADMIN;
  const isResponder =
    userProfile?.role === UserRole.RESPONDER ||
    userProfile?.role === UserRole.AUTHORITY ||
    userProfile?.role === UserRole.ADMIN;

  useEffect(() => {
    if (!firebaseUser || !id || !incident) return;
    const unsub = observeIncidentUpdates(firebaseUser.uid, id, isCommand, setUpdates);
    return () => unsub();
  }, [firebaseUser, id, incident, isCommand]);

  // Authority command dispatch form state
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('');
  const [selectedShelterId, setSelectedShelterId] = useState<string>('');
  const [overridePriority, setOverridePriority] = useState<string>('');
  const [overrideScore, setOverrideScore] = useState<string>('');
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [mergeTargetId, setMergeTargetId] = useState<string>('');
  const [commandBusy, setCommandBusy] = useState(false);

  // Responder mission execution state
  const [rescueNote, setRescueNote] = useState('');
  const [responderBusy, setResponderBusy] = useState(false);

  // Citizen reporter edit/cancel state
  const [editDesc, setEditDesc] = useState('');
  const [editPeople, setEditPeople] = useState(1);
  const [editSeverity, setEditSeverity] = useState('');
  const [citizenBusy, setCitizenBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    null | 'CITIZEN_CANCEL' | 'AUTHORITY_REJECT' | 'AUTHORITY_MERGE' | 'RESPONDER_RESOLVE'
  >(null);

  const rankedTeams = useMemo(() => {
    if (!incident) return [];
    return rankRescueTeams(incident.latitude, incident.longitude, incident.category, rescueTeams);
  }, [incident, rescueTeams]);

  const rankedHospitals = useMemo(() => {
    if (!incident) return [];
    return rankFacilities(incident.latitude, incident.longitude, FacilityType.HOSPITAL, facilities);
  }, [facilities, incident]);

  const rankedShelters = useMemo(() => {
    if (!incident) return [];
    return rankFacilities(incident.latitude, incident.longitude, FacilityType.SHELTER, facilities);
  }, [facilities, incident]);

  useEffect(() => {
    if (!incident) return;
    setSelectedTeamId(
      incident.assignedTeamId ||
        incident.aiRecommendedTeamId ||
        rankedTeams[0]?.item.id ||
        ''
    );
    setSelectedHospitalId(
      incident.recommendedHospitalId ||
        incident.aiRecommendedHospitalId ||
        rankedHospitals[0]?.item.id ||
        ''
    );
    setSelectedShelterId(
      incident.recommendedShelterId ||
        incident.aiRecommendedShelterId ||
        rankedShelters[0]?.item.id ||
        ''
    );
    setMergeTargetId(incident.possibleDuplicateOfId || '');
    setEditDesc(incident.description);
    setEditPeople(incident.affectedPeople);
    setEditSeverity(incident.severityInfo);
  }, [incident, rankedHospitals, rankedShelters, rankedTeams]);

  if (!incident) {
    return (
      <AppShell title="Incident Record" subtitle="Authorized emergency incident dossier">
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4 max-w-lg mx-auto">
          <ShieldAlert className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-display font-bold text-lg text-[#0A223C]">
            Incident Not Found or Restricted
          </h2>
          <p className="text-xs text-slate-600">
            This incident may still be syncing or requires Reporter, Assigned Responder, or Command
            authorization under Firestore security rules.
          </p>
          <Link
            to={getRoleDashboardPath(effectiveRole)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Dashboard
          </Link>
        </div>
      </AppShell>
    );
  }

  const evidenceUrl = base64ToDataUrl(incident.evidenceBase64);
  const distKm = haversineKm(userLat, userLon, incident.latitude, incident.longitude);
  const assignedTeam = rescueTeams.find((t) => t.id === incident.assignedTeamId);
  const assignedHospital = facilities.find((f) => f.id === incident.recommendedHospitalId);
  const assignedShelter = facilities.find((f) => f.id === incident.recommendedShelterId);

  const handleCommandAction = async (nextStatus: IncidentStatus) => {
    setCommandBusy(true);
    try {
      const teamObj =
        nextStatus === IncidentStatus.DISPATCHED
          ? rescueTeams.find((t) => t.id === selectedTeamId) ?? null
          : undefined;
      await verifyAndDispatch({
        incident,
        newStatus: nextStatus,
        overridePriority: overridePriority ? (overridePriority as PriorityLevel) : null,
        overrideScore: overrideScore ? Number(overrideScore) : null,
        overrideReason: overrideReason.trim() || null,
        team: teamObj,
        hospitalId: selectedHospitalId || null,
        shelterId: selectedShelterId || null,
        mergeDuplicateIntoId:
          nextStatus === IncidentStatus.MERGED_DUPLICATE ? mergeTargetId || null : null,
      });
    } finally {
      setCommandBusy(false);
    }
  };

  const handleResponderUpdate = async (nextStatus: IncidentStatus, fallbackMsg: string) => {
    setResponderBusy(true);
    try {
      await updateMissionStatus({
        incident,
        newStatus: nextStatus,
        rescueReport: rescueNote.trim() || fallbackMsg,
      });
      setRescueNote('');
      setConfirmAction(null);
    } finally {
      setResponderBusy(false);
    }
  };

  const isReporterEditable =
    incident.reporterId === userProfile?.userId && incident.status === IncidentStatus.SUBMITTED;

  const handleCitizenSave = async (cancelReport: boolean) => {
    setCitizenBusy(true);
    try {
      await updateCitizenIncident({
        incidentId: incident.id,
        description: editDesc,
        affectedPeople: editPeople,
        severityInfo: editSeverity,
        cancel: cancelReport,
      });
      setConfirmAction(null);
    } finally {
      setCitizenBusy(false);
    }
  };

  return (
    <AppShell
      title={incident.title}
      subtitle={`${DISASTER_CATEGORY_LABELS[incident.category]} · ${incident.locality} · ID ${incident.id}`}
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          to={getRoleDashboardPath(effectiveRole)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A223C] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Workspace
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <PriorityLabel level={incident.priorityLevel} score={incident.priorityScore} />
          <IncidentStatusLabel status={incident.status} />
          <Link
            to={`/map?focus=${incident.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52]"
          >
            <MapPin className="w-3.5 h-3.5" />
            View on Live Map
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Incident Dossier, AI Intelligence & Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Citizen SOS Report
                </p>
                <h2 className="font-display font-bold text-xl text-[#0A223C] mt-0.5">
                  {incident.title}
                </h2>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">
                Reported {formatTimestamp(incident.createdAt)}
              </span>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{incident.description}</p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">People Affected</p>
                <p className="font-display font-bold text-base text-[#0A223C] mt-0.5 flex items-center gap-1 tabular-nums">
                  <Users className="w-3.5 h-3.5 text-[#D92D20]" />
                  {incident.affectedPeople}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Severity Note</p>
                <p className="font-semibold text-[#0A223C] mt-0.5 truncate">
                  {incident.severityInfo || 'Standard'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Distance</p>
                <p className="font-semibold text-[#0A223C] mt-0.5 tabular-nums">
                  {formatDistance(distKm)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Reporter Contact</p>
                <p className="font-semibold text-[#0A223C] mt-0.5 truncate flex items-center gap-1">
                  <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                  {incident.contactInfo}
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3 pt-1">
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#D92D20]" />
                {incident.address || 'Coordinates Only'}, {incident.locality}
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                ({incident.latitude.toFixed(5)}, {incident.longitude.toFixed(5)})
              </span>
            </div>

            {evidenceUrl && (
              <div className="pt-2 space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">
                  Uploaded Scene Evidence {incident.evidenceLabel ? `(${incident.evidenceLabel})` : ''}
                </p>
                <img
                  src={evidenceUrl}
                  alt="Incident scene evidence"
                  className="max-h-72 rounded-xl border border-slate-200 object-cover"
                />
              </div>
            )}
          </div>

          {/* AI Triage Intelligence */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
                <Brain className="w-4 h-4 text-[#D92D20]" />
                AI Triage & Priority Intelligence
              </h3>
              <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200 text-[11px] font-mono font-semibold text-[#0A223C] tabular-nums">
                {incident.aiSource} · Confidence {Math.round(incident.aiConfidence * 100)}%
              </span>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed bg-[#F4F7FB] border border-slate-200 rounded-lg p-3.5">
              {incident.aiSummary}
            </p>

            {incident.aiUrgencyIndicators.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-600 mb-1.5">
                  Detected Urgency Signals:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {incident.aiUrgencyIndicators.map((ind) => (
                    <span
                      key={ind}
                      className="px-2 py-0.5 rounded bg-[#FEF3F2] border border-[#FECDCA] text-[11px] font-semibold text-[#B42318]"
                    >
                      {ind}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-xs text-slate-600">
              <strong className="text-[#0A223C]">Triage Rationale:</strong>{' '}
              {incident.aiRecommendationReason || 'Ranked by priority score and nearest available unit.'}
            </p>

            {incident.overrideReason && (
              <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] text-xs text-[#B54708]">
                <strong>Authority Priority Override Audit:</strong> {incident.overrideReason}
              </div>
            )}

            {incident.possibleDuplicateOfId && (
              <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] text-xs text-[#B54708] flex items-start gap-2">
                <GitMerge className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    Possible Duplicate Reference: {incident.possibleDuplicateOfId}
                  </p>
                  {incident.duplicateSimilarityNote && <p>{incident.duplicateSimilarityNote}</p>}
                </div>
              </div>
            )}
          </div>

          {/* Live Rescue Timeline */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0A223C]" />
              Live Dispatch & Rescue Timeline ({updates.length})
            </h3>
            {updates.length === 0 ? (
              <p className="text-xs text-slate-500">
                Awaiting live operational updates from Authority Command or field responders.
              </p>
            ) : (
              <div className="space-y-3">
                {updates.map((upd) => (
                  <div
                    key={upd.id}
                    className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0A223C]">
                        {upd.authorName} ({upd.authorRole})
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {upd.statusSnapshot} · {formatTimestamp(upd.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{upd.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Current Assignment, Authority Command Panel & Responder Execution */}
        <div className="lg:col-span-5 space-y-6">
          {/* Assigned Assets Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="font-display font-bold text-base text-[#0A223C]">
              Assigned Rescue & Care Routing
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-[#D92D20] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#0A223C]">
                    Rescue Unit: {incident.assignedTeamName || assignedTeam?.teamName || 'Pending Dispatch'}
                  </p>
                  {assignedTeam && (
                    <p className="text-slate-600">
                      {assignedTeam.contactChannel} · {assignedTeam.memberCount} members · ETA ~
                      {estimateEtaMinutes(
                        haversineKm(
                          assignedTeam.latitude,
                          assignedTeam.longitude,
                          incident.latitude,
                          incident.longitude
                        )
                      )}{' '}
                      min
                    </p>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                <Building2 className="w-4 h-4 text-[#0A223C] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#0A223C]">
                    Hospital: {assignedHospital?.name || 'Not assigned'}
                  </p>
                  {assignedHospital && (
                    <p className="text-slate-600">
                      {assignedHospital.availableUnits} beds open · {assignedHospital.contactNumber}
                    </p>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#067647] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#0A223C]">
                    Shelter: {assignedShelter?.name || 'Not assigned'}
                  </p>
                  {assignedShelter && (
                    <p className="text-slate-600">
                      {assignedShelter.availableUnits} spaces open · {assignedShelter.address}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {incident.rescueReport && (
              <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs text-[#067647]">
                <strong>Field Rescue Report:</strong> {incident.rescueReport}
              </div>
            )}
          </div>

          {/* Authority / Admin Verification & Dispatch Panel */}
          {isCommand && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#D92D20]" />
                Authority Verification & Dispatch
              </h3>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Recommended Rescue Team (Ranked by Readiness, Skill & Distance)
                  </label>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => setSelectedTeamId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">-- Select Rescue Team --</option>
                    {rankedTeams.map((rt) => (
                      <option key={rt.item.id} value={rt.item.id}>
                        {rt.item.teamName} ({rt.item.availabilityStatus}, {formatDistance(rt.distanceKm)}, ~{estimateEtaMinutes(rt.distanceKm)}m)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Hospital</label>
                    <select
                      value={selectedHospitalId}
                      onChange={(e) => setSelectedHospitalId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">None</option>
                      {rankedHospitals.map((h) => (
                        <option key={h.item.id} value={h.item.id}>
                          {h.item.name} ({h.item.availableUnits} beds · {formatDistance(h.distanceKm)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Shelter</label>
                    <select
                      value={selectedShelterId}
                      onChange={(e) => setSelectedShelterId(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">None</option>
                      {rankedShelters.map((s) => (
                        <option key={s.item.id} value={s.item.id}>
                          {s.item.name} ({s.item.availableUnits} free · {formatDistance(s.distanceKm)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Priority Override Audit */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <p className="font-semibold text-slate-700">
                    Optional Priority Override (Audited)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={overridePriority}
                      onChange={(e) => setOverridePriority(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">Keep ({incident.priorityLevel})</option>
                      {Object.values(PriorityLevel).map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={overrideScore}
                      onChange={(e) => setOverrideScore(e.target.value)}
                      placeholder={`Score (${incident.priorityScore})`}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 tabular-nums"
                    />
                  </div>
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Audit rationale for verification, override, or merge..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>

                {incident.status === IncidentStatus.RESOLVED ? (
                  <div className="pt-2 space-y-2">
                    <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs text-[#067647]">
                      Responder marked this incident <strong>Resolved</strong>. Authority Command can
                      log final closure verification with an optional audit note above.
                    </div>
                    <button
                      type="button"
                      disabled={commandBusy}
                      onClick={() => void handleCommandAction(IncidentStatus.RESOLVED)}
                      className="w-full py-2.5 rounded-lg bg-[#067647] text-white font-bold hover:opacity-95 cursor-pointer disabled:opacity-60"
                    >
                      Verify Incident Closure
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      type="button"
                      disabled={commandBusy}
                      onClick={() => void handleCommandAction(IncidentStatus.VERIFIED)}
                      className="py-2 rounded-lg border border-slate-300 text-[#0A223C] font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                    >
                      Mark Verified
                    </button>
                    <button
                      type="button"
                      disabled={commandBusy || !selectedTeamId}
                      onClick={() => void handleCommandAction(IncidentStatus.DISPATCHED)}
                      className="py-2 rounded-lg bg-[#D92D20] text-white font-bold hover:bg-[#B42318] cursor-pointer disabled:opacity-50"
                    >
                      Dispatch Rescue Unit
                    </button>
                    <button
                      type="button"
                      disabled={commandBusy}
                      onClick={() => setConfirmAction('AUTHORITY_MERGE')}
                      className="py-2 rounded-lg border border-[#FEDF89] bg-[#FFFAEB] text-[#B54708] font-semibold hover:opacity-90 cursor-pointer disabled:opacity-60"
                    >
                      Merge Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={commandBusy}
                      onClick={() => setConfirmAction('AUTHORITY_REJECT')}
                      className="py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                    >
                      Reject Report
                    </button>
                  </div>
                )}

                {(confirmAction === 'AUTHORITY_MERGE' || confirmAction === 'AUTHORITY_REJECT') && (
                  <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs space-y-2">
                    <p className="font-bold text-[#B42318]">
                      {confirmAction === 'AUTHORITY_MERGE'
                        ? 'Confirm merging this incident as a duplicate?'
                        : 'Confirm rejecting this SOS report?'}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={commandBusy}
                        onClick={() => {
                          const target =
                            confirmAction === 'AUTHORITY_MERGE'
                              ? IncidentStatus.MERGED_DUPLICATE
                              : IncidentStatus.REJECTED;
                          setConfirmAction(null);
                          void handleCommandAction(target);
                        }}
                        className="px-3 py-1.5 rounded bg-[#D92D20] text-white font-semibold cursor-pointer"
                      >
                        Confirm Action
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-3 py-1.5 rounded border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Citizen Reporter Self-Service Edit / Cancel Panel (SUBMITTED only) */}
          {isReporterEditable && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="font-display font-bold text-base text-[#0A223C]">
                Update or Cancel Your Submitted SOS
              </h3>
              <p className="text-xs text-slate-600">
                While awaiting verification, you can clarify conditions, update headcount, or cancel if safe.
              </p>
              <div className="space-y-2.5 text-xs">
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  placeholder="Update situation details..."
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={editPeople}
                    onChange={(e) => setEditPeople(Math.max(0, Number(e.target.value) || 0))}
                    className="px-3 py-2 rounded-lg border border-slate-300 tabular-nums"
                    aria-label="Affected People"
                  />
                  <input
                    type="text"
                    value={editSeverity}
                    onChange={(e) => setEditSeverity(e.target.value)}
                    placeholder="Severity condition"
                    className="px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={citizenBusy || editDesc.trim().length < 5}
                    onClick={() => void handleCitizenSave(false)}
                    className="px-4 py-2 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
                  >
                    Save Report Updates
                  </button>
                  <button
                    type="button"
                    disabled={citizenBusy}
                    onClick={() => setConfirmAction('CITIZEN_CANCEL')}
                    className="px-4 py-2 rounded-lg border border-[#FECDCA] text-[#B42318] font-semibold hover:bg-[#FEF3F2] disabled:opacity-60 cursor-pointer"
                  >
                    Cancel SOS Report
                  </button>
                </div>
                {confirmAction === 'CITIZEN_CANCEL' && (
                  <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] space-y-2">
                    <p className="font-bold text-[#B42318]">
                      Are you sure you are safe and want to withdraw this SOS request?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={citizenBusy}
                        onClick={() => void handleCitizenSave(true)}
                        className="px-3 py-1.5 rounded bg-[#D92D20] text-white font-semibold cursor-pointer"
                      >
                        Yes, Cancel SOS
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-3 py-1.5 rounded border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                      >
                        Keep Active
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Responder Execution Panel */}
          {isResponder && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#B54708]" />
                Field Mission Status Update
              </h3>
              <textarea
                rows={3}
                value={rescueNote}
                onChange={(e) => setRescueNote(e.target.value)}
                placeholder="Enter survivor condition, evacuated count, road blockage, or resolution report..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  disabled={responderBusy}
                  onClick={() =>
                    void handleResponderUpdate(
                      IncidentStatus.EN_ROUTE,
                      'Unit confirmed en route to target coordinates.'
                    )
                  }
                  className="py-2 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] cursor-pointer disabled:opacity-60"
                >
                  En Route
                </button>
                <button
                  type="button"
                  disabled={responderBusy}
                  onClick={() =>
                    void handleResponderUpdate(
                      IncidentStatus.RESCUE_IN_PROGRESS,
                      'On scene; active extraction and triage underway.'
                    )
                  }
                  className="py-2 rounded-lg bg-[#B54708] text-white font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60"
                >
                  In Progress
                </button>
                <button
                  type="button"
                  disabled={responderBusy}
                  onClick={() => setConfirmAction('RESPONDER_RESOLVE')}
                  className="inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-[#067647] text-white font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Resolve
                </button>
              </div>
              {confirmAction === 'RESPONDER_RESOLVE' && (
                <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs space-y-2">
                  <p className="font-bold text-[#067647]">
                    Confirm all survivors are safe and mark this mission RESOLVED?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={responderBusy}
                      onClick={() =>
                        void handleResponderUpdate(
                          IncidentStatus.RESOLVED,
                          'Survivors stabilized and scene cleared.'
                        )
                      }
                      className="px-3 py-1.5 rounded bg-[#067647] text-white font-semibold cursor-pointer"
                    >
                      Confirm Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-3 py-1.5 rounded border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
};
