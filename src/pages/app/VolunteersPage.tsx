import React, { useEffect, useMemo, useState } from 'react';
import { HandHeart, MapPin, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { useResQ } from '../../context/ResQContext';
import { formatDistance, haversineKm } from '../../lib/geoUtils';
import { UserRole, type VolunteerAvailability } from '../../types/domain';

export const VolunteersPage: React.FC = () => {
  const {
    userProfile,
    userLat,
    userLon,
    detectCurrentLocation,
    volunteers,
    saveVolunteer,
    assignVolunteerTask,
  } = useResQ();

  const canVerify =
    userProfile?.role === UserRole.AUTHORITY || userProfile?.role === UserRole.ADMIN;

  const myVolunteer = useMemo(
    () => volunteers.find((v) => v.userId === userProfile?.userId) ?? null,
    [userProfile?.userId, volunteers]
  );

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [locality, setLocality] = useState('');
  const [skillsRaw, setSkillsRaw] = useState('First Aid, Shelter Support, Logistics');
  const [availability, setAvailability] = useState<VolunteerAvailability>('AVAILABLE');
  const [checkInNote, setCheckInNote] = useState('');
  const [saving, setSaving] = useState(false);

  const [taskDrafts, setTaskDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (myVolunteer) {
      setDisplayName(myVolunteer.displayName);
      setPhone(myVolunteer.contactPhone);
      setLocality(myVolunteer.locality);
      setSkillsRaw(myVolunteer.skills.join(', '));
      setAvailability(myVolunteer.availability);
      setCheckInNote(myVolunteer.lastCheckInNote || '');
    } else if (userProfile) {
      setDisplayName((prev) => prev || userProfile.displayName);
      setPhone((prev) => prev || userProfile.phone || '');
    }
  }, [myVolunteer, userProfile]);

  const sortedVolunteers = useMemo(() => {
    return volunteers
      .map((v) => ({
        volunteer: v,
        distanceKm: haversineKm(userLat, userLon, v.latitude, v.longitude),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [userLat, userLon, volunteers]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !phone.trim() || !locality.trim()) return;
    setSaving(true);
    try {
      await detectCurrentLocation();
      await saveVolunteer({
        displayName: displayName.trim(),
        contactPhone: phone.trim(),
        locality: locality.trim(),
        latitude: userLat,
        longitude: userLon,
        skills: skillsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        availability,
        lastCheckInNote: checkInNote.trim(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell
      title="Community Volunteer Coordination Network"
      subtitle="Register emergency response skills, toggle availability, and coordinate safe community assistance"
    >
      <div className="mb-5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-4 text-xs text-[#1D4ED8] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Role Isolation Safeguard:</strong> Community volunteer registration does not
          elevate Firestore permissions. Authority verification and task assignments are logged for
          command coordination only.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Registration / Availability Profile */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <HandHeart className="w-4 h-4 text-[#D92D20]" />
              {myVolunteer ? 'My Volunteer Profile' : 'Register as Community Volunteer'}
            </h2>
            {myVolunteer?.verifiedByAuthority && (
              <span className="px-2 py-0.5 rounded bg-[#ECFDF3] border border-[#ABEFC6] text-[11px] font-bold text-[#067647]">
                Verified
              </span>
            )}
          </div>

          {myVolunteer?.assignedTask && (
            <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] text-xs text-[#B54708]">
              <strong>Command Assignment:</strong> {myVolunteer.assignedTask}
            </div>
          )}

          <form onSubmit={(e) => void handleSave(e)} className="space-y-3 text-xs">
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Full Name *"
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Contact Phone *"
                className="px-3 py-2 rounded-lg border border-slate-300"
              />
              <input
                type="text"
                required
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="Neighborhood / District *"
                className="px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Emergency Skills (Comma-separated)
              </label>
              <input
                type="text"
                value={skillsRaw}
                onChange={(e) => setSkillsRaw(e.target.value)}
                placeholder="First Aid, Boat Operation, Multilingual Support..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Availability</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value as VolunteerAvailability)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                <option value="AVAILABLE">AVAILABLE — Ready to Assist</option>
                <option value="BUSY">BUSY — Currently Assigned</option>
                <option value="OFFLINE">OFFLINE — Unavailable</option>
              </select>
            </div>
            <input
              type="text"
              value={checkInNote}
              onChange={(e) => setCheckInNote(e.target.value)}
              placeholder="Optional status check-in note (e.g., Have 4x4 truck)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving Profile...' : 'Save Volunteer Availability'}
            </button>
          </form>
        </div>

        {/* Nearby Volunteers Directory */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display font-bold text-base text-[#0A223C]">
            Nearby Registered Volunteers ({sortedVolunteers.length})
          </h2>
          {sortedVolunteers.length === 0 ? (
            <p className="text-xs text-slate-500">
              No community volunteers registered yet. Be the first in your district to check in.
            </p>
          ) : (
            <div className="space-y-3">
              {sortedVolunteers.map(({ volunteer: v, distanceKm }) => (
                <div
                  key={v.id}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-[#0A223C]" />
                      <span className="text-sm font-bold text-[#0A223C]">{v.displayName}</span>
                      {v.verifiedByAuthority && (
                        <span className="px-2 py-0.5 rounded bg-[#ECFDF3] border border-[#ABEFC6] text-[10px] font-bold text-[#067647]">
                          Authority Verified
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                        v.availability === 'AVAILABLE'
                          ? 'bg-[#ECFDF3] text-[#067647] border-[#ABEFC6]'
                          : v.availability === 'BUSY'
                            ? 'bg-[#FFFAEB] text-[#B54708] border-[#FEDF89]'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {v.availability}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#D92D20]" />
                      {v.locality} ({formatDistance(distanceKm)})
                    </span>
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      {v.contactPhone}
                    </span>
                  </p>

                  {v.skills.length > 0 && (
                    <p className="text-xs text-[#0A223C]">
                      <strong>Skills:</strong> {v.skills.join(' · ')}
                    </p>
                  )}

                  {v.lastCheckInNote && (
                    <p className="text-[11px] text-slate-500 italic">"{v.lastCheckInNote}"</p>
                  )}

                  {v.assignedTask && (
                    <p className="text-xs font-semibold text-[#B54708]">
                      Assigned Task: {v.assignedTask}
                    </p>
                  )}

                  {canVerify && (
                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={taskDrafts[v.id] ?? v.assignedTask ?? ''}
                        onChange={(e) =>
                          setTaskDrafts((prev) => ({ ...prev, [v.id]: e.target.value }))
                        }
                        placeholder="Assign shelter or logistics task..."
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void assignVolunteerTask({
                            volunteerId: v.id,
                            verified: true,
                            assignedTask:
                              taskDrafts[v.id]?.trim() || 'Assist local shelter check-in',
                          })
                        }
                        className="px-3 py-1.5 rounded bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] cursor-pointer"
                      >
                        Verify & Assign
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
};
