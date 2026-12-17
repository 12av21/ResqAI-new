import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Search,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { formatTimestamp, MissingStatusLabel } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import { formatDistance, haversineKm } from '../../lib/geoUtils';
import {
  base64ToDataUrl,
  compressImageFile,
  MAX_COMPRESSED_BASE64_LENGTH,
  validateImageUpload,
} from '../../lib/imageUtils';
import { MissingStatus, UserRole } from '../../types/domain';

export const MissingPersonsPage: React.FC = () => {
  const {
    userProfile,
    userLat,
    userLon,
    missingPersons,
    reportMissingPerson,
    runMissingPersonMatch,
    verifyMissingPerson,
  } = useResQ();

  const canVerifyHuman =
    userProfile?.role === UserRole.AUTHORITY || userProfile?.role === UserRole.ADMIN;

  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MissingStatus>('ALL');
  const [showRegister, setShowRegister] = useState(false);

  // Registration form
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState(32);
  const [gender, setGender] = useState('Female');
  const [lastKnown, setLastKnown] = useState('');
  const [description, setDescription] = useState('');
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [regBusy, setRegBusy] = useState(false);

  // Candidate comparison state per record
  const [matchTargetId, setMatchTargetId] = useState<string | null>(null);
  const [candidateNotes, setCandidateNotes] = useState('');
  const [candidateBase64, setCandidateBase64] = useState<string | null>(null);
  const [candidateError, setCandidateError] = useState<string | null>(null);
  const [matchBusy, setMatchBusy] = useState(false);
  const [verifyNotes, setVerifyNotes] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return missingPersons.filter((mp) => {
      if (statusFilter !== 'ALL' && mp.status !== statusFilter) return false;
      if (
        q &&
        !mp.fullName.toLowerCase().includes(q) &&
        !mp.lastKnownLocation.toLowerCase().includes(q) &&
        !mp.physicalDescription.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [missingPersons, searchQ, statusFilter]);

  const handlePhotoUpload = async (
    file: File | undefined,
    target: 'reference' | 'candidate'
  ) => {
    if (!file) return;
    const setTargetError = target === 'reference' ? setPhotoError : setCandidateError;
    const validationError = validateImageUpload(file);
    if (validationError) {
      setTargetError(validationError);
      return;
    }
    const compressed = await compressImageFile(file, 512, 0.72);
    if (!compressed || compressed.base64.length > MAX_COMPRESSED_BASE64_LENGTH) {
      setTargetError('Photo could not be compressed under the 300 KB limit.');
      return;
    }
    setTargetError(null);
    if (target === 'reference') {
      setPhotoBase64(compressed.base64);
      setPhotoPreview(compressed.dataUrl);
    } else {
      setCandidateBase64(compressed.base64);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !lastKnown.trim() || !description.trim()) return;
    setRegBusy(true);
    try {
      await reportMissingPerson({
        fullName: fullName.trim(),
        age: Math.max(0, Math.min(125, age)),
        gender,
        physicalDescription: description.trim(),
        lastKnownLocation: lastKnown.trim(),
        latitude: userLat,
        longitude: userLon,
        photoBase64,
        publicVisible: true,
      });
      setFullName('');
      setLastKnown('');
      setDescription('');
      setPhotoBase64(null);
      setPhotoPreview(null);
      setShowRegister(false);
    } finally {
      setRegBusy(false);
    }
  };

  const handleRunCandidateMatch = async (mp: (typeof missingPersons)[number]) => {
    if (!candidateNotes.trim() && !candidateBase64) return;
    setMatchBusy(true);
    try {
      await runMissingPersonMatch({
        person: mp,
        candidateBase64,
        candidateNotes: candidateNotes.trim() || 'Visual candidate photo uploaded for comparison.',
      });
      setMatchTargetId(null);
      setCandidateNotes('');
      setCandidateBase64(null);
    } finally {
      setMatchBusy(false);
    }
  };

  return (
    <AppShell
      title="Missing-Person Registry & AI Verification"
      subtitle="Register missing individuals, evaluate candidate matches with AI vision, and enforce human verification"
    >
      {/* Human-in-the-loop disclaimer */}
      <div className="mb-5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-4 text-xs text-[#1D4ED8] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Human Verification Gate:</strong> AI photo and descriptor comparison only flags
          potential candidate leads (<em>CANDIDATE_FOUND</em>). Only authorized Authorities or
          Administrators may confirm identity as <em>VERIFIED_FOUND</em>.
        </span>
      </div>

      {/* Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search name, location, description..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
          >
            <option value="ALL">All Statuses</option>
            <option value={MissingStatus.MISSING}>Missing</option>
            <option value={MissingStatus.CANDIDATE_FOUND}>Candidate Match</option>
            <option value={MissingStatus.VERIFIED_FOUND}>Verified Found</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowRegister((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D92D20] text-white text-xs font-bold hover:bg-[#B42318] cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          {showRegister ? 'Close Form' : 'Report Missing Person'}
        </button>
      </div>

      {showRegister && (
        <form
          onSubmit={(e) => void handleRegister(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 mb-6 space-y-4"
        >
          <h2 className="font-display font-bold text-base text-[#0A223C]">
            Register Missing Individual
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name *"
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300"
            />
            <input
              type="number"
              min={0}
              max={125}
              required
              value={age}
              onChange={(e) => setAge(Math.max(0, Number(e.target.value) || 0))}
              placeholder="Age"
              className="px-3 py-2 rounded-lg border border-slate-300 tabular-nums"
            />
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value="Female">Female</option>
              <option value="Male">Male</option>
              <option value="Non-binary">Non-binary</option>
              <option value="Unspecified">Unspecified</option>
            </select>
            <input
              type="text"
              required
              value={lastKnown}
              onChange={(e) => setLastKnown(e.target.value)}
              placeholder="Last Known Location / Shelter Area *"
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300"
            />
            <label className="md:col-span-2 flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#0A223C]" />
              <span>{photoBase64 ? 'Reference photo compressed & attached' : 'Upload Reference Photo (Optional)'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handlePhotoUpload(e.target.files?.[0], 'reference');
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {photoError && (
            <p className="text-xs font-medium text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-lg px-3 py-2">
              {photoError}
            </p>
          )}
          {photoPreview && (
            <img
              src={photoPreview}
              alt="Reference preview"
              className="w-24 h-24 rounded-lg object-cover border border-slate-200"
            />
          )}
          <textarea
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Height, clothing worn, distinguishing marks, medical needs..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
          />
          <button
            type="submit"
            disabled={regBusy}
            className="px-5 py-2.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer disabled:opacity-60"
          >
            {regBusy ? 'Registering...' : 'Publish Missing Report'}
          </button>
        </form>
      )}

      {/* Registry Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filtered.length === 0 ? (
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="font-display font-bold text-base text-[#0A223C]">
              No Matching Missing-Person Records
            </p>
            <p className="text-xs text-slate-500">
              Submit a new report if someone is unaccounted for in an affected zone.
            </p>
          </div>
        ) : (
          filtered.map((mp) => {
            const imgUrl = base64ToDataUrl(mp.photoBase64);
            const distKm = haversineKm(userLat, userLon, mp.latitude, mp.longitude);
            const isMatchingThis = matchTargetId === mp.id;

            return (
              <div
                key={mp.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex gap-4">
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={mp.fullName}
                      className="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                      <Users className="w-7 h-7 text-slate-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-base text-[#0A223C]">
                        {mp.fullName}
                      </h3>
                      <MissingStatusLabel status={mp.status} />
                    </div>
                    <p className="text-xs text-slate-600">
                      Age {mp.age} · {mp.gender} · Reported {formatTimestamp(mp.createdAt)}
                    </p>
                    <p className="text-xs text-slate-600 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#D92D20] shrink-0" />
                      {mp.lastKnownLocation} ({formatDistance(distKm)})
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {mp.physicalDescription}
                </p>

                {mp.aiCandidateSummary && (
                  <div className="p-3 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] text-xs text-[#B54708] space-y-1">
                    <p className="font-bold">
                      AI Candidate Evaluation ({Math.round((mp.aiSimilarityScore ?? 0) * 100)}%
                      similarity)
                    </p>
                    <p>{mp.aiCandidateSummary}</p>
                  </div>
                )}

                {mp.verificationNote && (
                  <div className="p-3 rounded-lg bg-[#ECFDF3] border border-[#ABEFC6] text-xs text-[#067647]">
                    <strong>Authority Verification:</strong> {mp.verificationNote}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMatchTargetId(isMatchingThis ? null : mp.id);
                      setCandidateNotes('');
                      setCandidateBase64(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0A223C] hover:bg-slate-50 cursor-pointer"
                  >
                    {isMatchingThis ? 'Close Candidate Check' : 'Run AI Candidate Match'}
                  </button>

                  {canVerifyHuman && mp.status !== MissingStatus.VERIFIED_FOUND && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={verifyNotes[mp.id] ?? ''}
                        onChange={(e) =>
                          setVerifyNotes((prev) => ({ ...prev, [mp.id]: e.target.value }))
                        }
                        placeholder="Verification note..."
                        className="px-2.5 py-1 rounded border border-slate-300 text-[11px] w-36"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void verifyMissingPerson(
                            mp.id,
                            true,
                            verifyNotes[mp.id]?.trim() || 'Identity verified in person by Authority.'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#067647] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Confirm Found
                      </button>
                      {mp.status === MissingStatus.CANDIDATE_FOUND && (
                        <button
                          type="button"
                          onClick={() =>
                            void verifyMissingPerson(
                              mp.id,
                              false,
                              verifyNotes[mp.id]?.trim() || 'Candidate ruled out on review.'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 text-slate-600 text-[11px] font-semibold cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          Dismiss
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isMatchingThis && (
                  <div className="p-4 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-2.5 text-xs">
                    <p className="font-bold text-[#0A223C]">
                      Compare Shelter / Rescue Sighting with AI Vision
                    </p>
                    <input
                      type="text"
                      value={candidateNotes}
                      onChange={(e) => setCandidateNotes(e.target.value)}
                      placeholder="Sighting details, clothing, shelter ward, or distinguishing features..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{candidateBase64 ? 'Candidate photo attached' : 'Attach Candidate Photo'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            void handlePhotoUpload(e.target.files?.[0], 'candidate');
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={matchBusy || (!candidateNotes.trim() && !candidateBase64)}
                        onClick={() => void handleRunCandidateMatch(mp)}
                        className="px-4 py-1.5 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] disabled:opacity-50 cursor-pointer"
                      >
                        {matchBusy ? 'Evaluating...' : 'Analyze Candidate'}
                      </button>
                    </div>
                    {candidateError && (
                      <p className="text-[11px] font-medium text-[#B42318] bg-[#FEF3F2] border border-[#FECDCA] rounded-lg px-2.5 py-1.5">
                        {candidateError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </AppShell>
  );
};
