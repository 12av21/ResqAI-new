import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Check,
  ClipboardList,
  Copy,
  Plus,
  Save,
  Shield,
  Sliders,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { IncidentCard } from '../../components/IncidentCard';
import { formatTimestamp, TeamAvailabilityLabel } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import { haversineKm } from '../../lib/geoUtils';
import {
  FacilityStatus,
  FacilityType,
  IncidentStatus,
  TeamAvailability,
  USER_ROLE_LABELS,
  UserRole,
} from '../../types/domain';

export const AdminDashboardPage: React.FC = () => {
  const {
    userProfile,
    userLat,
    userLon,
    isOnline,
    allUsers,
    rescueTeams,
    facilities,
    allIncidents,
    missingPersons,
    volunteers,
    auditLogs,
    systemSettings,
    offlineQueue,
    updateAdminUserRbac,
    adminCreateUser,
    upsertRescueTeam,
    upsertFacility,
    saveSystemSettingsConfig,
    seedRegionalInfrastructure,
  } = useResQ();

  const [tab, setTab] = useState<'rbac' | 'emergencies' | 'resources' | 'config' | 'audit' | 'health'>('rbac');
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [pendingRbacConfirm, setPendingRbacConfirm] = useState<{
    userId: string;
    label: string;
    nextRole: UserRole;
    nextActive: boolean;
  } | null>(null);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>(UserRole.RESPONDER);
  const [newUserDept, setNewUserDept] = useState('');
  const [newUserRegion, setNewUserRegion] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [createUserBusy, setCreateUserBusy] = useState(false);
  const [createUserError, setCreateUserError] = useState<string | null>(null);
  const [createdSetupResult, setCreatedSetupResult] = useState<{
    email: string;
    role: UserRole;
    passwordSetupLink?: string;
  } | null>(null);
  const [copiedSetupLink, setCopiedSetupLink] = useState(false);
  const [incidentSearch, setIncidentSearch] = useState('');
  const [incidentStatusFilter, setIncidentStatusFilter] = useState<'ALL' | IncidentStatus>('ALL');

  // Config sliders & toggles
  const [criticalT, setCriticalT] = useState(systemSettings.criticalThreshold);
  const [highT, setHighT] = useState(systemSettings.highThreshold);
  const [medT, setMedT] = useState(systemSettings.mediumThreshold);
  const [geminiEnabled, setGeminiEnabled] = useState(systemSettings.geminiTriageEnabled);
  const [autoDup, setAutoDup] = useState(systemSettings.autoDuplicateCheck);
  const [maintMode, setMaintMode] = useState(systemSettings.maintenanceMode);

  // Add Rescue Team form
  const [teamName, setTeamName] = useState('');
  const [teamChannel, setTeamChannel] = useState('TAC-01');
  const [teamSkills, setTeamSkills] = useState('FLOOD, MEDICAL');
  const [teamCount, setTeamCount] = useState(6);

  // Add Facility form
  const [facName, setFacName] = useState('');
  const [facType, setFacType] = useState<FacilityType>(FacilityType.HOSPITAL);
  const [facAddress, setFacAddress] = useState('');
  const [facPhone, setFacPhone] = useState('+1-800-555-0100');
  const [facCap, setFacCap] = useState(120);
  const [facAvail, setFacAvail] = useState(40);

  // Server health snapshot
  const [healthInfo, setHealthInfo] = useState<{
    status: string;
    geminiConfigured: boolean;
    projectId: string;
    timestamp: string;
  } | null>(null);

  useEffect(() => {
    setCriticalT(systemSettings.criticalThreshold);
    setHighT(systemSettings.highThreshold);
    setMedT(systemSettings.mediumThreshold);
    setGeminiEnabled(systemSettings.geminiTriageEnabled);
    setAutoDup(systemSettings.autoDuplicateCheck);
    setMaintMode(systemSettings.maintenanceMode);
  }, [systemSettings]);

  useEffect(() => {
    if (tab !== 'health') return;
    void fetch('/api/health')
      .then((r) => r.json())
      .then(setHealthInfo)
      .catch(() => setHealthInfo(null));
  }, [tab]);

  const activeAdminCount = useMemo(
    () => allUsers.filter((u) => u.role === UserRole.ADMIN && u.active).length,
    [allUsers]
  );

  const roleCounts = useMemo(
    () => ({
      CITIZEN: allUsers.filter((u) => u.role === UserRole.CITIZEN).length,
      RESPONDER: allUsers.filter((u) => u.role === UserRole.RESPONDER).length,
      AUTHORITY: allUsers.filter((u) => u.role === UserRole.AUTHORITY).length,
      ADMIN: allUsers.filter((u) => u.role === UserRole.ADMIN).length,
      SUSPENDED: allUsers.filter((u) => !u.active).length,
    }),
    [allUsers]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
      if (userStatusFilter === 'ACTIVE' && !u.active) return false;
      if (userStatusFilter === 'SUSPENDED' && u.active) return false;
      if (
        q &&
        !u.displayName.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allUsers, userRoleFilter, userSearch, userStatusFilter]);

  const filteredIncidents = useMemo(() => {
    const q = incidentSearch.trim().toLowerCase();
    return allIncidents.filter((i) => {
      if (incidentStatusFilter !== 'ALL' && i.status !== incidentStatusFilter) return false;
      if (
        q &&
        !i.title.toLowerCase().includes(q) &&
        !i.locality.toLowerCase().includes(q) &&
        !i.reporterName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allIncidents, incidentSearch, incidentStatusFilter]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSystemSettingsConfig({
      ...systemSettings,
      criticalThreshold: criticalT,
      highThreshold: highT,
      mediumThreshold: medT,
      geminiTriageEnabled: geminiEnabled,
      autoDuplicateCheck: autoDup,
      maintenanceMode: maintMode,
    });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateUserError(null);
    setCreatedSetupResult(null);
    setCopiedSetupLink(false);
    setCreateUserBusy(true);
    try {
      const result = await adminCreateUser({
        displayName: newUserName.trim(),
        email: newUserEmail.trim(),
        role: newUserRole,
        department: newUserDept.trim() || undefined,
        region: newUserRegion.trim() || undefined,
        phone: newUserPhone.trim() || undefined,
        password: newUserPassword || undefined,
      });
      setCreatedSetupResult({
        email: result.user.email,
        role: result.user.role,
        passwordSetupLink: result.passwordSetupLink,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserDept('');
      setNewUserRegion('');
      setNewUserPhone('');
      setNewUserPassword('');
    } catch (err) {
      setCreateUserError(err instanceof Error ? err.message : 'Unable to provision account.');
    } finally {
      setCreateUserBusy(false);
    }
  };

  const handleAddTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim() || !userProfile) return;
    await upsertRescueTeam({
      id: '',
      teamName: teamName.trim(),
      leaderUid: userProfile.userId,
      capabilities: teamSkills
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
      memberCount: teamCount,
      availabilityStatus: TeamAvailability.AVAILABLE,
      latitude: userLat,
      longitude: userLon,
      contactChannel: teamChannel,
      publicVisible: true,
    });
    setTeamName('');
  };

  const handleAddFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facName.trim() || !facAddress.trim()) return;
    await upsertFacility({
      id: '',
      name: facName.trim(),
      facilityType: facType,
      address: facAddress.trim(),
      latitude: userLat,
      longitude: userLon,
      contactNumber: facPhone,
      totalCapacity: facCap,
      availableUnits: facAvail,
      emergencyCapabilities:
        facType === FacilityType.HOSPITAL
          ? ['TRAUMA', 'ICU', 'TRIAGE']
          : ['FOOD_WATER', 'POWER_BACKUP'],
      operationalStatus: FacilityStatus.OPEN,
      publicVisible: true,
    });
    setFacName('');
    setFacAddress('');
  };

  return (
    <AppShell
      title="Admin Governance & System Control"
      subtitle="Manage RBAC roles, rescue infrastructure, AI priority thresholds, and immutable audit logs"
    >
      {/* Top Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Users (C/R/Au/Ad)</p>
          <p className="font-display font-bold text-lg text-[#0A223C] mt-1 tabular-nums">
            {allUsers.length}{' '}
            <span className="text-xs font-normal text-slate-500">
              ({roleCounts.CITIZEN}/{roleCounts.RESPONDER}/{roleCounts.AUTHORITY}/{roleCounts.ADMIN})
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Suspended Accounts</p>
          <p className="font-display font-bold text-2xl text-[#B42318] mt-1 tabular-nums">
            {roleCounts.SUSPENDED}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Active / Resolved SOS</p>
          <p className="font-display font-bold text-2xl text-[#D92D20] mt-1 tabular-nums">
            {
              allIncidents.filter(
                (i) =>
                  i.status !== IncidentStatus.RESOLVED &&
                  i.status !== IncidentStatus.REJECTED &&
                  i.status !== IncidentStatus.MERGED_DUPLICATE
              ).length
            }{' '}
            /{' '}
            <span className="text-[#067647]">
              {allIncidents.filter((i) => i.status === IncidentStatus.RESOLVED).length}
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Teams / Facilities</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {rescueTeams.length} / {facilities.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Missing / Volunteers</p>
          <p className="font-display font-bold text-2xl text-[#0A223C] mt-1 tabular-nums">
            {missingPersons.length} / {volunteers.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">Audit Entries</p>
          <p className="font-display font-bold text-2xl text-[#067647] mt-1 tabular-nums">
            {auditLogs.length}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-slate-200 pb-3">
        {[
          { id: 'rbac', label: 'Users & RBAC', icon: Users },
          { id: 'emergencies', label: `Emergencies (${allIncidents.length})`, icon: AlertTriangle },
          { id: 'resources', label: 'Teams & Facilities', icon: Truck },
          { id: 'config', label: 'AI & Thresholds', icon: Sliders },
          { id: 'audit', label: 'Audit Logs', icon: ClipboardList },
          { id: 'health', label: 'System Reliability', icon: Activity },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-[#0A223C] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'rbac' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base text-[#0A223C]">
                  Role-Based Access Control Directory ({filteredUsers.length} / {allUsers.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Provision Citizen, Responder, or Authority accounts and manage active RBAC permissions. Last-active-Admin protection is enforced.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateUser((prev) => !prev);
                  setCreateUserError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {showCreateUser ? 'Close Provisioning' : 'Provision Account'}
              </button>
            </div>

            {showCreateUser && (
              <form
                onSubmit={(e) => void handleCreateUser(e)}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#0A223C]">
                    Provision New Account via Server Admin SDK
                  </p>
                  <span className="text-[11px] text-slate-500">
                    Responder &amp; Authority accounts require Department &amp; Region
                  </span>
                </div>

                {createUserError && (
                  <div className="p-2.5 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs text-[#B42318]">
                    {createUserError}
                  </div>
                )}

                {createdSetupResult && (
                  <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs text-[#067647] space-y-2">
                    <p className="font-semibold">
                      Provisioned {createdSetupResult.role} account for {createdSetupResult.email}.
                    </p>
                    {createdSetupResult.passwordSetupLink ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] break-all bg-white/80 px-2 py-1 rounded border border-[#ABEFC6]">
                          {createdSetupResult.passwordSetupLink}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(createdSetupResult.passwordSetupLink || '');
                            setCopiedSetupLink(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#067647] text-white font-semibold cursor-pointer"
                        >
                          {copiedSetupLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedSetupLink ? 'Copied' : 'Copy Setup Link'}
                        </button>
                      </div>
                    ) : (
                      <p>Temporary password configured; user can sign in immediately.</p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Full Name *"
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="Email Address *"
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value={UserRole.RESPONDER}>Responder</option>
                    <option value={UserRole.AUTHORITY}>Authority</option>
                    <option value={UserRole.CITIZEN}>Citizen</option>
                  </select>
                  <input
                    type="text"
                    required={newUserRole === UserRole.RESPONDER || newUserRole === UserRole.AUTHORITY}
                    value={newUserDept}
                    onChange={(e) => setNewUserDept(e.target.value)}
                    placeholder={
                      newUserRole === UserRole.CITIZEN
                        ? 'Department (optional)'
                        : 'Department * (e.g. SwiftWater Unit)'
                    }
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    required={newUserRole === UserRole.RESPONDER || newUserRole === UserRole.AUTHORITY}
                    value={newUserRegion}
                    onChange={(e) => setNewUserRegion(e.target.value)}
                    placeholder={
                      newUserRole === UserRole.CITIZEN
                        ? 'Region (optional)'
                        : 'Region * (e.g. District 4 North)'
                    }
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="tel"
                    value={newUserPhone}
                    onChange={(e) => setNewUserPhone(e.target.value)}
                    placeholder="Phone (optional)"
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="password"
                    minLength={8}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Temp password (leave blank for invite link)"
                    className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <button
                    type="submit"
                    disabled={createUserBusy}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#D92D20] text-white text-xs font-semibold hover:bg-[#B42318] disabled:opacity-60 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {createUserBusy ? 'Provisioning...' : 'Create Account'}
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by name or email..."
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as 'ALL' | UserRole)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Roles</option>
                {Object.values(UserRole).map((r) => (
                  <option key={r} value={r}>
                    {USER_ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <select
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'SUSPENDED')}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="SUSPENDED">Suspended Only</option>
              </select>
            </div>
            {pendingRbacConfirm && (
              <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#B54708]">
                  Confirm governance change: {pendingRbacConfirm.label}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const c = pendingRbacConfirm;
                      setPendingRbacConfirm(null);
                      void updateAdminUserRbac(c.userId, c.nextRole, c.nextActive);
                    }}
                    className="px-3 py-1 rounded bg-[#D92D20] text-white font-semibold cursor-pointer"
                  >
                    Confirm Change
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRbacConfirm(null)}
                    className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Unit / Region</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isSelf = u.userId === userProfile?.userId;
                  const isSoleAdmin =
                    u.role === UserRole.ADMIN && u.active && activeAdminCount <= 1;
                  const locked = isSelf || isSoleAdmin;
                  return (
                    <tr key={u.userId}>
                      <td className="px-4 py-3 font-semibold text-[#0A223C]">
                        {u.displayName}
                        {isSoleAdmin && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-600">
                            Sole Active Admin
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {u.department || u.region ? (
                          <span>
                            {u.department || '—'}
                            {u.region ? ` · ${u.region}` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          disabled={locked}
                          value={u.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as UserRole;
                            if (u.role === UserRole.ADMIN && nextRole !== UserRole.ADMIN) {
                              setPendingRbacConfirm({
                                userId: u.userId,
                                label: `Demote ${u.email} from Admin to ${nextRole}`,
                                nextRole,
                                nextActive: u.active,
                              });
                            } else {
                              void updateAdminUserRbac(u.userId, nextRole, u.active);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold disabled:opacity-60"
                        >
                          {Object.values(UserRole).map((r) => (
                            <option key={r} value={r}>
                              {USER_ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => {
                            if (u.active) {
                              setPendingRbacConfirm({
                                userId: u.userId,
                                label: `Suspend account ${u.email}`,
                                nextRole: u.role,
                                nextActive: false,
                              });
                            } else {
                              void updateAdminUserRbac(u.userId, u.role, true);
                            }
                          }}
                          className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                            u.active
                              ? 'bg-[#ECFDF3] border-[#ABEFC6] text-[#067647]'
                              : 'bg-[#FEF3F2] border-[#FECDCA] text-[#B42318]'
                          }`}
                        >
                          {u.active ? 'Active' : 'Suspended'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'emergencies' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-[#0A223C]">
                Platform Emergency Oversight ({filteredIncidents.length})
              </h2>
              <p className="text-xs text-slate-500">
                Inspect any incident dossier to override priority, reassign rescue teams, or resolve escalations.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={incidentSearch}
                onChange={(e) => setIncidentSearch(e.target.value)}
                placeholder="Search title, locality, reporter..."
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <select
                value={incidentStatusFilter}
                onChange={(e) => setIncidentStatusFilter(e.target.value as 'ALL' | IncidentStatus)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="ALL">All Statuses</option>
                {Object.values(IncidentStatus).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {filteredIncidents.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No incidents match the selected filters.
            </p>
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

      {tab === 'resources' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void seedRegionalInfrastructure()}
              className="px-4 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
            >
              Seed Sample Regional Teams & Facilities
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#D92D20]" />
                Rescue Teams ({rescueTeams.length})
              </h3>
              <form onSubmit={(e) => void handleAddTeam(e)} className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Team Name *"
                  className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={teamSkills}
                  onChange={(e) => setTeamSkills(e.target.value)}
                  placeholder="Capabilities (comma separated)"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={teamChannel}
                    onChange={(e) => setTeamChannel(e.target.value)}
                    placeholder="Channel"
                    className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={teamCount}
                    onChange={(e) => setTeamCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Register Rescue Team
                </button>
              </form>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {rescueTeams.map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#0A223C]">{t.teamName}</p>
                      <p className="text-[11px] text-slate-600">
                        {t.memberCount} members · {t.capabilities.join(', ')}
                      </p>
                    </div>
                    <TeamAvailabilityLabel status={t.availabilityStatus} />
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#067647]" />
                Hospitals & Shelters ({facilities.length})
              </h3>
              <form onSubmit={(e) => void handleAddFacility(e)} className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={facName}
                  onChange={(e) => setFacName(e.target.value)}
                  placeholder="Facility Name *"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <select
                  value={facType}
                  onChange={(e) => setFacType(e.target.value as FacilityType)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value={FacilityType.HOSPITAL}>Hospital</option>
                  <option value={FacilityType.SHELTER}>Shelter</option>
                </select>
                <input
                  type="text"
                  required
                  value={facAddress}
                  onChange={(e) => setFacAddress(e.target.value)}
                  placeholder="Address *"
                  className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  value={facCap}
                  onChange={(e) => setFacCap(Math.max(1, Number(e.target.value) || 1))}
                  placeholder="Capacity"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  value={facAvail}
                  onChange={(e) => setFacAvail(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="Available Units"
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={facPhone}
                  onChange={(e) => setFacPhone(e.target.value)}
                  placeholder="Phone"
                  className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Register Facility
                </button>
              </form>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {facilities.map((f) => (
                  <div key={f.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-xs font-bold text-[#0A223C]">
                      {f.name} ({f.facilityType})
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {f.availableUnits}/{f.totalCapacity} open · {f.address}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'config' && (
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-5"
        >
          <div>
            <h2 className="font-display font-bold text-lg text-[#0A223C] flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#D92D20]" />
              Emergency Priority Thresholds & AI Controls
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Changes immediately affect incoming AI & deterministic priority classifications and
              are recorded in Audit Logs.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span>CRITICAL Threshold</span>
                <span className="font-mono text-[#D92D20]">{criticalT}+</span>
              </div>
              <input
                type="range"
                min={50}
                max={95}
                value={criticalT}
                onChange={(e) => setCriticalT(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span>HIGH Threshold</span>
                <span className="font-mono text-[#B54708]">{highT}+</span>
              </div>
              <input
                type="range"
                min={30}
                max={75}
                value={highT}
                onChange={(e) => setHighT(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span>MEDIUM Threshold</span>
                <span className="font-mono text-[#1D4ED8]">{medT}+</span>
              </div>
              <input
                type="range"
                min={10}
                max={50}
                value={medT}
                onChange={(e) => setMedT(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100 text-sm">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-medium text-slate-700">Enable Gemini AI Incident Triage</span>
              <input
                type="checkbox"
                checked={geminiEnabled}
                onChange={(e) => setGeminiEnabled(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-medium text-slate-700">
                Automatic 5 km Duplicate Detection
              </span>
              <input
                type="checkbox"
                checked={autoDup}
                onChange={(e) => setAutoDup(e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="font-medium text-slate-700">Platform Maintenance Notice Mode</span>
              <input
                type="checkbox"
                checked={maintMode}
                onChange={(e) => setMaintMode(e.target.checked)}
              />
            </label>
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0A223C] text-white text-sm font-semibold hover:bg-[#102E52] cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save System Configuration
          </button>
        </form>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-display font-bold text-base text-[#0A223C]">
              Immutable Operational Audit Trail ({auditLogs.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {formatTimestamp(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#0A223C]">{log.actorEmail}</span>{' '}
                      <span className="text-slate-500">({log.actorRole})</span>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[#0A223C]">{log.action}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {log.targetType} / {log.targetId}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'health' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-2xl space-y-4">
          <h2 className="font-display font-bold text-lg text-[#0A223C]">
            Runtime & Offline Sync Diagnostics
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Browser Connectivity</p>
              <p className="font-bold text-sm text-[#0A223C] mt-1">
                {isOnline ? 'Online (Firestore Live)' : 'Offline (IndexedDB Queue Active)'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Pending Local SOS Queue</p>
              <p className="font-bold text-sm text-[#0A223C] mt-1 tabular-nums">
                {offlineQueue.length} item(s)
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Express AI Proxy Health</p>
              <p className="font-bold text-sm text-[#0A223C] mt-1">
                {healthInfo ? `${healthInfo.status.toUpperCase()} (${healthInfo.projectId})` : 'Checking...'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-slate-500">Server Gemini Integration</p>
              <p className="font-bold text-sm text-[#0A223C] mt-1">
                {healthInfo
                  ? healthInfo.geminiConfigured
                    ? 'Gemini Server Key Active'
                    : 'Deterministic Fallback Active'
                  : 'Checking...'}
              </p>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
