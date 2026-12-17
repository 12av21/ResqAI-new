import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Languages,
  LocateFixed,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { useResQ, type SosSubmissionOutcome } from '../context/ResQContext';
import {
  compressImageFile,
  MAX_COMPRESSED_BASE64_LENGTH,
  validateImageUpload,
} from '../lib/imageUtils';
import { offlineSafetyGuide, streamEmergencyGuidance } from '../lib/resqAiClient';
import { DISASTER_CATEGORY_LABELS, DisasterCategory } from '../types/domain';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const LANGUAGES = ['English', 'Hindi', 'Spanish', 'French', 'Arabic', 'Portuguese'];

export const SosSubmissionForm: React.FC<{
  onSubmitted?: (outcome: SosSubmissionOutcome) => void;
}> = ({ onSubmitted }) => {
  const {
    userProfile,
    isOnline,
    userLat,
    userLon,
    gpsBusy,
    gpsDetected,
    gpsStatusNote,
    detectCurrentLocation,
    setManualCoordinates,
    submitSosReport,
  } = useResQ();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DisasterCategory>(DisasterCategory.FLOOD);
  const [description, setDescription] = useState('');
  const [severityInfo, setSeverityInfo] = useState('Urgent assistance required');
  const [affectedPeople, setAffectedPeople] = useState(2);
  const [locality, setLocality] = useState('');
  const [address, setAddress] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [language, setLanguage] = useState('English');
  const [locationConsent, setLocationConsent] = useState(true);
  const [evidenceBase64, setEvidenceBase64] = useState<string | null>(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState<string | null>(null);
  const [evidenceLabel, setEvidenceLabel] = useState<string | null>(null);

  const [listening, setListening] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<SosSubmissionOutcome | null>(null);

  const [guideOpen, setGuideOpen] = useState(false);
  const [guideText, setGuideText] = useState('');
  const [guideLoading, setGuideLoading] = useState(false);

  useEffect(() => {
    if (userProfile && !contactInfo) {
      setContactInfo(userProfile.phone || userProfile.email);
    }
  }, [userProfile, contactInfo]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationError = validateImageUpload(file);
    if (validationError) {
      setErrorMsg(validationError);
      e.target.value = '';
      return;
    }
    const compressed = await compressImageFile(file, 640, 0.72);
    if (!compressed || compressed.base64.length > MAX_COMPRESSED_BASE64_LENGTH) {
      setErrorMsg('Photo could not be compressed under 300 KB limit.');
      e.target.value = '';
      return;
    }
    setEvidenceBase64(compressed.base64);
    setEvidencePreviewUrl(compressed.dataUrl);
    setEvidenceLabel(file.name.slice(0, 120));
    setErrorMsg(null);
  };

  const handleVoiceDictation = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('Voice dictation is not supported in this browser; type your emergency report.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang =
      language === 'Spanish'
        ? 'es-ES'
        : language === 'Hindi'
          ? 'hi-IN'
          : language === 'French'
            ? 'fr-FR'
            : language === 'Arabic'
              ? 'ar-SA'
              : 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    setErrorMsg(null);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
        if (!title.trim()) {
          setTitle(transcript.slice(0, 80));
        }
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  const handleOneTapEmergency = async () => {
    setErrorMsg(null);
    if (!locationConsent) {
      setErrorMsg('Confirm GPS/location sharing consent before sending an SOS.');
      return;
    }
    setSubmitting(true);
    try {
      await detectCurrentLocation();
      const res = await submitSosReport({
        title: `URGENT ONE-TAP SOS (${DISASTER_CATEGORY_LABELS[category]})`,
        category,
        description:
          description.trim() ||
          `Immediate rescue assistance requested via One-Tap Emergency SOS at coordinates ${userLat.toFixed(4)}, ${userLon.toFixed(4)}.`,
        severityInfo: 'CRITICAL IMMEDIATE DISTRESS',
        affectedPeople: Math.max(1, affectedPeople),
        locality: locality.trim() || 'GPS Sector',
        address: address.trim() || `GPS ${userLat.toFixed(5)}, ${userLon.toFixed(5)}`,
        contactInfo: contactInfo || userProfile?.email || 'Citizen SOS',
        latitude: userLat,
        longitude: userLon,
        language,
        forceOfflineOnly: false,
      });
      setOutcome(res);
      onSubmitted?.(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send One-Tap SOS.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (forceOfflineOnly: boolean) => {
    setErrorMsg(null);
    if (!locationConsent) {
      setErrorMsg('Please confirm location-sharing consent to dispatch emergency help.');
      return;
    }
    if (title.trim().length < 3) {
      setErrorMsg('Enter an incident title (at least 3 characters).');
      return;
    }
    if (description.trim().length < 5) {
      setErrorMsg('Describe the emergency situation (at least 5 characters).');
      return;
    }
    if (locality.trim().length < 2 || address.trim().length < 2) {
      setErrorMsg('Provide both locality/neighborhood and street/landmark address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitSosReport({
        title,
        category,
        description,
        severityInfo,
        affectedPeople,
        locality,
        address,
        contactInfo,
        latitude: userLat,
        longitude: userLon,
        evidenceBase64,
        evidenceLabel,
        language,
        forceOfflineOnly,
      });
      setOutcome(res);
      setTitle('');
      setDescription('');
      setEvidenceBase64(null);
      setEvidencePreviewUrl(null);
      setEvidenceLabel(null);
      onSubmitted?.(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit SOS report.');
    } finally {
      setSubmitting(false);
    }
  };

  const openSafetyGuidance = async () => {
    setGuideOpen(true);
    setGuideLoading(true);
    setGuideText(offlineSafetyGuide(category));
    await streamEmergencyGuidance({
      category,
      locality: locality.trim() || 'your area',
      language,
      isOnline,
      onChunk: (fullText) => setGuideText(fullText),
    });
    setGuideLoading(false);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 text-[#D92D20] mb-1">
            <ShieldAlert className="w-5 h-5" />
            <h2 className="font-display font-bold text-lg text-[#0A223C]">
              Report Emergency SOS
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            {isOnline
              ? 'Online: Gemini AI triage & duplicate checks run automatically on submit.'
              : 'Offline: Report saves to IndexedDB and auto-syncs when connectivity returns.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50">
            <Languages className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="SOS Submission Language"
              className="text-xs font-semibold text-[#0A223C] bg-transparent focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void openSafetyGuidance()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#0A223C] hover:bg-slate-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D92D20]" />
            Safety Guidance
          </button>
        </div>
      </div>

      {/* One-Tap Immediate Distress Trigger */}
      <div className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FECDCA] flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#B42318]">Immediate Life-Threatening Emergency?</p>
          <p className="text-[11px] text-[#B42318]">
            Locks GPS and dispatches a high-priority SOS ticket with a single tap.
          </p>
        </div>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleOneTapEmergency()}
          className="px-4 py-2 rounded-lg bg-[#D92D20] text-white text-xs font-bold hover:bg-[#B42318] disabled:opacity-60 cursor-pointer shrink-0"
        >
          One-Tap Critical SOS
        </button>
      </div>

      {outcome && (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#067647] shrink-0 mt-0.5" />
            <div className="text-xs text-[#067647] space-y-1">
              <p className="font-bold">SOS Recorded</p>
              <p>{outcome.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOutcome(null)}
            className="text-[#067647] cursor-pointer"
            aria-label="Close confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-xs font-medium text-[#B42318]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Incident Title *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Rising floodwater trapping ground-floor residents"
            maxLength={140}
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Disaster Category *
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as DisasterCategory)}
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          >
            {Object.values(DisasterCategory).map((cat) => (
              <option key={cat} value={cat}>
                {DISASTER_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Affected People Count
          </label>
          <input
            type="number"
            min={0}
            max={1000000}
            value={affectedPeople}
            onChange={(e) => setAffectedPeople(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div className="md:col-span-2">
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Emergency Description ({language} accepted) *
            </label>
            <button
              type="button"
              onClick={handleVoiceDictation}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                listening
                  ? 'bg-[#D92D20] text-white'
                  : 'bg-slate-100 text-[#0A223C] hover:bg-slate-200'
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {listening ? 'Listening...' : 'Voice SOS Dictation'}
            </button>
          </div>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
            placeholder="Describe injuries, access blockages, water depth, structural damage, or immediate dangers..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Severity & Condition
          </label>
          <input
            type="text"
            value={severityInfo}
            onChange={(e) => setSeverityInfo(e.target.value)}
            maxLength={200}
            placeholder="e.g., Elderly trapped, power down"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Contact Phone / Radio / Email *
          </label>
          <input
            type="text"
            value={contactInfo}
            onChange={(e) => setContactInfo(e.target.value)}
            maxLength={120}
            placeholder="+1-555-0192"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Locality / District *
          </label>
          <input
            type="text"
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            maxLength={120}
            placeholder="e.g., Bayview District"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Street Address or Landmark *
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            maxLength={250}
            placeholder="e.g., 420 Harbor Rd near Bridge Pier 3"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0A223C]/20 focus:border-[#0A223C]"
          />
        </div>

        <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0A223C]">GPS Coordinates & Privacy Consent</p>
              <p className="text-[11px] text-slate-500">
                {gpsStatusNote ||
                  (gpsDetected
                    ? 'Device location locked.'
                    : 'Click Detect GPS or enter coordinates manually.')}
              </p>
            </div>
            <button
              type="button"
              disabled={gpsBusy}
              onClick={() => void detectCurrentLocation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] disabled:opacity-60 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              {gpsBusy ? 'Locating...' : 'Detect Current Location'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Latitude
              </label>
              <input
                type="number"
                step="0.000001"
                value={userLat}
                onChange={(e) => setManualCoordinates(Number(e.target.value), userLon)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Longitude
              </label>
              <input
                type="number"
                step="0.000001"
                value={userLon}
                onChange={(e) => setManualCoordinates(userLat, Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
              />
            </div>
          </div>
          <label className="flex items-start gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={locationConsent}
              onChange={(e) => setLocationConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              I consent to share these coordinates and incident details solely with verified ResQAI
              rescue responders and emergency authorities.
            </span>
          </label>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Visual Photo Evidence (Optional · auto-compressed under 300 KB)
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Camera className="w-4 h-4 text-[#0A223C]" />
              {evidenceLabel ? 'Change Photo' : 'Attach Scene Photo'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handlePhotoUpload(e)}
                className="hidden"
              />
            </label>
            {evidencePreviewUrl && (
              <div className="flex items-center gap-2">
                <img
                  src={evidencePreviewUrl}
                  alt="Incident evidence preview"
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                />
                <span className="text-xs text-slate-600 truncate max-w-[180px]">
                  {evidenceLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEvidenceBase64(null);
                    setEvidencePreviewUrl(null);
                    setEvidenceLabel(null);
                  }}
                  className="text-xs text-[#D92D20] font-semibold hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          disabled={submitting}
          onClick={() => void handleSubmit(false)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D92D20] text-white text-sm font-semibold hover:bg-[#B42318] disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
          {submitting
            ? 'Analyzing & Dispatching...'
            : isOnline
              ? 'Send Emergency SOS'
              : 'Save SOS to Offline Queue'}
        </button>

        {isOnline && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <WifiOff className="w-4 h-4" />
            Save Local (Offline Queue)
          </button>
        )}
      </div>

      {guideOpen && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-[#0A223C] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D92D20]" />
              {DISASTER_CATEGORY_LABELS[category]} Immediate Safety Protocol ({language})
              {guideLoading ? ' (Streaming...)' : ''}
            </p>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Close safety protocol"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed">
            {guideText}
          </pre>
        </div>
      )}
    </div>
  );
};
