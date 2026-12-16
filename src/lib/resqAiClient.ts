import { auth } from './firebase';
import {
  formatDistance,
  haversineKm,
  jaccardTextSimilarity,
  RankedItem,
  rankFacilities,
  rankRescueTeams,
} from './geoUtils';
import {
  DisasterCategory,
  DISASTER_CATEGORY_LABELS,
  Facility,
  FacilityType,
  type HazardReport,
  Incident,
  IncidentStatus,
  parseDisasterCategory,
  PriorityLevel,
  RescueTeam,
  type RiskZoneEstimate,
  SystemSettings,
} from '../types/domain';

export interface AiIncidentAnalysis {
  suggestedCategory: DisasterCategory;
  priorityLevel: PriorityLevel;
  priorityScore: number;
  summary: string;
  priorityRationale: string;
  missingInfoWarnings: string[];
  urgencyIndicators: string[];
  confidence: number;
  recommendedTeamId?: string;
  recommendedHospitalId?: string;
  recommendedShelterId?: string;
  recommendationReason: string;
  possibleDuplicateOfId?: string;
  duplicateNote?: string;
  aiSource: 'GEMINI' | 'FALLBACK_RULES';
  errorNotice?: string;
}

export interface AiFaceComparisonResult {
  similarityScore: number;
  candidateSummary: string;
  usedGemini: boolean;
  errorNotice?: string;
}

function scoreToPriority(score: number, settings: SystemSettings): PriorityLevel {
  if (score >= settings.criticalThreshold) return PriorityLevel.CRITICAL;
  if (score >= settings.highThreshold) return PriorityLevel.HIGH;
  if (score >= settings.mediumThreshold) return PriorityLevel.MEDIUM;
  return PriorityLevel.LOW;
}

function buildGeospatialReason(
  team?: RankedItem<RescueTeam>,
  hospital?: RankedItem<Facility>,
  shelter?: RankedItem<Facility>
): string {
  const parts: string[] = [];
  if (team) {
    parts.push(`Nearest unit: ${team.item.teamName} (${formatDistance(team.distanceKm)})`);
  }
  if (hospital) {
    parts.push(
      `Hospital: ${hospital.item.name} (${hospital.item.availableUnits} beds, ${formatDistance(hospital.distanceKm)})`
    );
  }
  if (shelter) {
    parts.push(
      `Shelter: ${shelter.item.name} (${shelter.item.availableUnits} spaces, ${formatDistance(shelter.distanceKm)})`
    );
  }
  return parts.length === 0
    ? 'Awaiting local facility & team registration.'
    : parts.join(' · ');
}

function deterministicFallbackAnalysis(params: {
  title: string;
  category: DisasterCategory;
  description: string;
  severityInfo: string;
  affectedPeople: number;
  bestTeam?: RankedItem<RescueTeam>;
  bestHospital?: RankedItem<Facility>;
  bestShelter?: RankedItem<Facility>;
  nearbyCandidates: Array<{ incident: Incident; distanceKm: number }>;
  settings: SystemSettings;
  notice: string;
}): AiIncidentAnalysis {
  const {
    title,
    category,
    description,
    severityInfo,
    affectedPeople,
    bestTeam,
    bestHospital,
    bestShelter,
    nearbyCandidates,
    settings,
    notice,
  } = params;

  const combined = `${title} ${description} ${severityInfo}`.toLowerCase();
  let score = 25;
  const indicators: string[] = [];
  const missingWarnings: string[] = [];

  if (affectedPeople <= 0) {
    missingWarnings.push('Affected people count not specified (defaulted to 0).');
  }
  if (description.trim().length < 25) {
    missingWarnings.push('Brief incident description — exact hazards or access barriers unconfirmed.');
  }

  if (affectedPeople >= 20) {
    score += 28;
    indicators.push(`Mass casualty/impact (${affectedPeople} people)`);
  } else if (affectedPeople >= 5) {
    score += 18;
    indicators.push(`Multiple affected (${affectedPeople} people)`);
  } else if (affectedPeople >= 1) {
    score += 10;
  }

  const criticalKeywords = [
    'trapped',
    'collapse',
    'unconscious',
    'bleeding',
    'rising water',
    'fire spreading',
    'gas leak',
    'explosion',
    'critical',
    'urgent',
    'life',
  ];
  for (const kw of criticalKeywords) {
    if (combined.includes(kw)) {
      score += 12;
      if (indicators.length < 5) indicators.push(`Keyword: ${kw}`);
    }
  }

  if (
    category === DisasterCategory.BUILDING_COLLAPSE ||
    category === DisasterCategory.EARTHQUAKE ||
    category === DisasterCategory.FIRE
  ) {
    score += 15;
  } else if (
    category === DisasterCategory.FLOOD ||
    category === DisasterCategory.LANDSLIDE ||
    category === DisasterCategory.CYCLONE
  ) {
    score += 10;
  }

  const finalScore = Math.max(10, Math.min(99, Math.round(score)));
  const level = scoreToPriority(finalScore, settings);

  const dupMatch = settings.autoDuplicateCheck
    ? nearbyCandidates.find(
        (c) =>
          c.distanceKm <= 1.5 &&
          (c.incident.category === category ||
            jaccardTextSimilarity(c.incident.description, description) >= 0.28)
      )
    : undefined;

  return {
    suggestedCategory: category,
    priorityLevel: level,
    priorityScore: finalScore,
    summary: `${DISASTER_CATEGORY_LABELS[category]} incident: ${title} (${affectedPeople} affected). ${severityInfo.slice(0, 80)}`,
    priorityRationale: `Deterministic rule score ${finalScore}/100 derived from category (${category}), affected count (${affectedPeople}), and ${indicators.length} urgency indicator(s).`,
    missingInfoWarnings: missingWarnings,
    urgencyIndicators: indicators.length > 0 ? indicators : ['Standard emergency triage'],
    confidence: 0.68,
    recommendedTeamId: bestTeam?.item.id,
    recommendedHospitalId: bestHospital?.item.id,
    recommendedShelterId: bestShelter?.item.id,
    recommendationReason: buildGeospatialReason(bestTeam, bestHospital, bestShelter),
    possibleDuplicateOfId: dupMatch?.incident.id,
    duplicateNote: dupMatch
      ? `Within ${formatDistance(dupMatch.distanceKm)} of active ${dupMatch.incident.category} report (${dupMatch.incident.title}).`
      : undefined,
    aiSource: 'FALLBACK_RULES',
    errorNotice: notice,
  };
}

export async function analyzeIncidentWithAi(params: {
  title: string;
  selectedCategory: DisasterCategory;
  description: string;
  severityInfo: string;
  affectedPeople: number;
  locality: string;
  latitude: number;
  longitude: number;
  evidenceBase64?: string | null;
  language?: string;
  activeIncidents: Incident[];
  teams: RescueTeam[];
  facilities: Facility[];
  settings: SystemSettings;
  isOnline: boolean;
}): Promise<AiIncidentAnalysis> {
  const {
    title,
    selectedCategory,
    description,
    severityInfo,
    affectedPeople,
    locality,
    latitude,
    longitude,
    evidenceBase64,
    language,
    activeIncidents,
    teams,
    facilities,
    settings,
    isOnline,
  } = params;

  const rankedTeams = rankRescueTeams(latitude, longitude, selectedCategory, teams);
  const rankedHospitals = rankFacilities(latitude, longitude, FacilityType.HOSPITAL, facilities);
  const rankedShelters = rankFacilities(latitude, longitude, FacilityType.SHELTER, facilities);

  const bestTeam = rankedTeams[0];
  const bestHospital = rankedHospitals[0];
  const bestShelter = rankedShelters[0];

  const nearbyCandidates = activeIncidents
    .filter(
      (inc) =>
        inc.status !== IncidentStatus.MERGED_DUPLICATE && inc.status !== IncidentStatus.RESOLVED
    )
    .map((incident) => ({
      incident,
      distanceKm: haversineKm(latitude, longitude, incident.latitude, incident.longitude),
    }))
    .filter((c) => c.distanceKm <= 5.0)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 5);

  if (!isOnline || !settings.geminiTriageEnabled) {
    return deterministicFallbackAnalysis({
      title,
      category: selectedCategory,
      description,
      severityInfo,
      affectedPeople,
      bestTeam,
      bestHospital,
      bestShelter,
      nearbyCandidates,
      settings,
      notice: !isOnline
        ? 'Offline deterministic scoring applied'
        : 'Gemini triage disabled in system settings',
    });
  }

  const candidatesText =
    nearbyCandidates.length === 0
      ? 'None within 5 km.'
      : nearbyCandidates
          .map(
            (c, idx) =>
              `[${idx}] id=${c.incident.id}, title=${c.incident.title}, category=${c.incident.category}, dist=${formatDistance(c.distanceKm)}, desc=${c.incident.description.slice(0, 120)}`
          )
          .join('\n');

  const resourcesText = [
    `Top Team: ${bestTeam ? `${bestTeam.item.teamName} (${formatDistance(bestTeam.distanceKm)}, status=${bestTeam.item.availabilityStatus}, skills=${bestTeam.item.capabilities.join(', ')})` : 'None'}`,
    `Top Hospital: ${bestHospital ? `${bestHospital.item.name} (${formatDistance(bestHospital.distanceKm)}, beds=${bestHospital.item.availableUnits})` : 'None'}`,
    `Top Shelter: ${bestShelter ? `${bestShelter.item.name} (${formatDistance(bestShelter.distanceKm)}, spaces=${bestShelter.item.availableUnits})` : 'None'}`,
  ].join('\n');

  try {
    const token = await auth.currentUser?.getIdToken();
    const response = await fetch('/api/ai/analyze-incident', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        title,
        selectedCategory,
        description,
        severityInfo,
        affectedPeople,
        locality,
        latitude,
        longitude,
        evidenceBase64,
        language,
        thresholds: {
          criticalThreshold: settings.criticalThreshold,
          highThreshold: settings.highThreshold,
          mediumThreshold: settings.mediumThreshold,
        },
        candidatesText,
        resourcesText,
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `HTTP ${response.status}`);
    }

    const json = (await response.json()) as {
      category?: string;
      priorityScore?: number;
      summary?: string;
      priorityRationale?: string;
      missingInfoWarnings?: string[];
      urgencyIndicators?: string[];
      confidence?: number;
      recommendationReason?: string;
      duplicateIndex?: number;
      duplicateNote?: string;
    };

    const aiCategory = parseDisasterCategory(json.category ?? selectedCategory);
    const score = Math.max(0, Math.min(100, Math.round(Number(json.priorityScore ?? 60))));
    const priorityLevel = scoreToPriority(score, settings);
    const summary =
      json.summary?.trim() || `${title} reported at ${locality} (${affectedPeople} affected).`;
    const priorityRationale =
      json.priorityRationale?.trim() ||
      `AI triage scored ${score}/100 based on reported risk and affected population.`;
    const missingInfoWarnings = Array.isArray(json.missingInfoWarnings)
      ? json.missingInfoWarnings.filter((s) => typeof s === 'string' && s.trim().length > 0).slice(0, 4)
      : [];
    const indicators = Array.isArray(json.urgencyIndicators)
      ? json.urgencyIndicators.filter((s) => typeof s === 'string' && s.trim().length > 0).slice(0, 5)
      : ['Standard triage'];
    const confidence = Math.max(0, Math.min(1, Number(json.confidence ?? 0.82)));
    const reason =
      json.recommendationReason?.trim() ||
      buildGeospatialReason(bestTeam, bestHospital, bestShelter);
    const dupIdx = typeof json.duplicateIndex === 'number' ? json.duplicateIndex : -1;
    const dupIncident =
      settings.autoDuplicateCheck && dupIdx >= 0 && dupIdx < nearbyCandidates.length
        ? nearbyCandidates[dupIdx].incident
        : undefined;
    const dupNote =
      dupIncident && json.duplicateNote?.trim() ? json.duplicateNote.trim() : undefined;

    return {
      suggestedCategory: aiCategory,
      priorityLevel,
      priorityScore: score,
      summary,
      priorityRationale,
      missingInfoWarnings,
      urgencyIndicators: indicators,
      confidence,
      recommendedTeamId: bestTeam?.item.id,
      recommendedHospitalId: bestHospital?.item.id,
      recommendedShelterId: bestShelter?.item.id,
      recommendationReason: reason,
      possibleDuplicateOfId: dupIncident?.id,
      duplicateNote: dupNote,
      aiSource: 'GEMINI',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI service unavailable';
    return deterministicFallbackAnalysis({
      title,
      category: selectedCategory,
      description,
      severityInfo,
      affectedPeople,
      bestTeam,
      bestHospital,
      bestShelter,
      nearbyCandidates,
      settings,
      notice: `Gemini unavailable (${message}); deterministic rule fallback applied.`,
    });
  }
}

export async function compareMissingPersonWithAi(params: {
  personName: string;
  physicalDescription: string;
  referenceBase64?: string | null;
  candidateBase64?: string | null;
  candidateNotes: string;
  isOnline: boolean;
}): Promise<AiFaceComparisonResult> {
  const {
    personName,
    physicalDescription,
    referenceBase64,
    candidateBase64,
    candidateNotes,
    isOnline,
  } = params;

  if (!referenceBase64 && !candidateBase64 && !candidateNotes.trim()) {
    return {
      similarityScore: 0,
      candidateSummary:
        'Provide a candidate photo or field observation notes to evaluate similarity.',
      usedGemini: false,
      errorNotice: 'Missing candidate evidence',
    };
  }

  const fallbackCompare = (notice: string): AiFaceComparisonResult => {
    const textSim = Math.max(
      0.15,
      Math.min(0.85, jaccardTextSimilarity(physicalDescription, candidateNotes))
    );
    return {
      similarityScore: textSim,
      candidateSummary: `Rule-based descriptor match (${Math.round(textSim * 100)}%). Human authority verification required before confirming identity.`,
      usedGemini: false,
      errorNotice: notice,
    };
  };

  if (!isOnline) {
    return fallbackCompare('Offline mode; text-similarity fallback applied.');
  }

  try {
    const token = await auth.currentUser?.getIdToken();
    const response = await fetch('/api/ai/compare-missing-person', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        personName,
        physicalDescription,
        referenceBase64,
        candidateBase64,
        candidateNotes,
      }),
    });
    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || `HTTP ${response.status}`);
    }
    const json = (await response.json()) as {
      similarityScore?: number;
      visualComparisonNotes?: string;
    };
    const score = Math.max(0, Math.min(1, Number(json.similarityScore ?? 0.5)));
    return {
      similarityScore: score,
      candidateSummary:
        json.visualComparisonNotes?.trim() ||
        'AI candidate review complete. Requires human verification.',
      usedGemini: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'error';
    return fallbackCompare(`Gemini vision unavailable (${msg}); text-similarity fallback used.`);
  }
}

export function offlineSafetyGuide(category: DisasterCategory): string {
  switch (category) {
    case DisasterCategory.FLOOD:
      return '• Move immediately to higher ground or upper floors.\n• Never walk or drive through moving floodwater.\n• Disconnect main electrical power if water enters the structure.\n• Keep emergency kit, drinking water, and charged phone ready.\n• Signal rescuers from windows or rooftops with bright cloth or flashlight.';
    case DisasterCategory.EARTHQUAKE:
      return '• DROP, COVER, and HOLD ON under sturdy furniture away from windows.\n• Stay indoors until shaking stops; avoid elevators.\n• If outdoors, move to an open area clear of buildings and power lines.\n• Expect aftershocks and check for gas leaks before using flames.\n• Use text/SOS queue if voice networks are congested.';
    case DisasterCategory.FIRE:
      return '• Evacuate immediately; stay low below smoke layer.\n• Feel doors with the back of your hand before opening.\n• Never use elevators; use stairwells.\n• If trapped, seal door gaps with wet cloth and signal from a window.\n• Move upwind to the designated assembly area.';
    case DisasterCategory.LANDSLIDE:
      return '• Evacuate immediately if you hear rumbling or see shifting soil/cracks.\n• Move laterally away from the slide path toward stable high ground.\n• Stay alert for secondary slides and flooded debris flows.\n• Avoid river valleys and steep cut slopes.';
    case DisasterCategory.CYCLONE:
      return '• Stay inside an interior windowless room on the lowest safe floor.\n• Do not go outside during the calm eye of the storm.\n• Keep away from glass doors and skylights.\n• Monitor official advisories and conserve device battery.';
    case DisasterCategory.BUILDING_COLLAPSE:
      return '• Cover mouth and nose with cloth to filter dust.\n• Do not light matches or move heavy debris that could destabilize voids.\n• Tap on pipes or walls rhythmically so rescue teams can locate you.\n• Conserve energy and shout only when rescuers are near.';
    case DisasterCategory.INDUSTRIAL:
      return '• Move crosswind/upwind away from smoke or chemical plumes.\n• Close all windows, doors, and HVAC vents if sheltering in place.\n• Rinse exposed skin/eyes with clean water immediately.\n• Follow hazmat perimeter orders from responders.';
    default:
      return '• Move to a safe, well-lit location away from immediate hazards.\n• Account for family members and render basic first aid if trained.\n• Keep your GPS and ResQAI SOS queue active.\n• Follow instructions from verified rescue authorities.';
  }
}

export async function streamEmergencyGuidance(params: {
  category: DisasterCategory;
  locality: string;
  language?: string;
  isOnline: boolean;
  onChunk: (fullText: string) => void;
}): Promise<string> {
  const { category, locality, language, isOnline, onChunk } = params;
  if (!isOnline) {
    const guide = offlineSafetyGuide(category);
    onChunk(guide);
    return guide;
  }

  try {
    const token = await auth.currentUser?.getIdToken();
    const response = await fetch('/api/ai/guidance', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        categoryLabel: DISASTER_CATEGORY_LABELS[category],
        locality,
        language,
      }),
    });

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (!payload) continue;
        const parsed = JSON.parse(payload) as { delta?: string; error?: string; done?: boolean };
        if (parsed.error) throw new Error(parsed.error);
        if (parsed.delta) {
          fullText += parsed.delta;
          onChunk(fullText);
        }
      }
    }

    if (!fullText.trim()) {
      const guide = offlineSafetyGuide(category);
      onChunk(guide);
      return guide;
    }
    return fullText;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unavailable';
    const fallback = `${offlineSafetyGuide(category)}\n\n(Offline safety protocol shown — Gemini guidance ${msg})`;
    onChunk(fallback);
    return fallback;
  }
}

export async function predictDisasterRiskZones(params: {
  incidents: Incident[];
  hazards: HazardReport[];
  isOnline: boolean;
}): Promise<{
  disclaimer: string;
  zones: RiskZoneEstimate[];
  source: 'GEMINI' | 'SPATIAL_FALLBACK';
}> {
  const { incidents, hazards, isOnline } = params;
  const fallbackDisclaimer =
    'AI Risk Estimate derived from historical database incidents & citizen hazard reports (not an official meteorological forecast).';

  const localityMap = new Map<string, { count: number; maxScore: number; topCategory: string }>();
  for (const inc of incidents) {
    const key = inc.locality || 'Regional Sector';
    const cur = localityMap.get(key) ?? { count: 0, maxScore: 0, topCategory: inc.category };
    cur.count += 1;
    if (inc.priorityScore > cur.maxScore) {
      cur.maxScore = inc.priorityScore;
      cur.topCategory = inc.category;
    }
    localityMap.set(key, cur);
  }
  for (const haz of hazards.filter((h) => h.active && h.hazardType !== 'SAFE_ZONE')) {
    const key = haz.locality || 'Regional Sector';
    const cur = localityMap.get(key) ?? { count: 0, maxScore: 55, topCategory: haz.hazardType };
    cur.count += 1;
    localityMap.set(key, cur);
  }

  const ruleZones: RiskZoneEstimate[] = Array.from(localityMap.entries())
    .sort((a, b) => b[1].maxScore - a[1].maxScore || b[1].count - a[1].count)
    .slice(0, 5)
    .map(([locality, stats]) => ({
      locality,
      hazardType: stats.topCategory,
      riskLevel:
        stats.maxScore >= 80 || stats.count >= 3
          ? 'HIGH'
          : stats.maxScore >= 55
            ? 'ELEVATED'
            : 'MODERATE',
      rationale: `${stats.count} recorded incident/hazard report(s); peak urgency score ${stats.maxScore}/100.`,
      earlyWarningAction: `Pre-position teams and monitor evacuation corridors near ${locality}.`,
    }));

  if (!isOnline || (incidents.length === 0 && hazards.length === 0)) {
    return {
      disclaimer: fallbackDisclaimer,
      zones: ruleZones,
      source: 'SPATIAL_FALLBACK',
    };
  }

  const summaryLines = [
    ...incidents
      .slice(0, 40)
      .map(
        (i) =>
          `INCIDENT locality=${i.locality}, cat=${i.category}, score=${i.priorityScore}, status=${i.status}, affected=${i.affectedPeople}`
      ),
    ...hazards
      .slice(0, 20)
      .map((h) => `HAZARD locality=${h.locality}, type=${h.hazardType}, severity=${h.severity}`),
  ].join('\n');

  try {
    const token = await auth.currentUser?.getIdToken();
    const resp = await fetch('/api/ai/risk-prediction', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ historicalSummary: summaryLines }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      disclaimer?: string;
      zones?: RiskZoneEstimate[];
    };
    if (!Array.isArray(data.zones) || data.zones.length === 0) {
      throw new Error('Empty AI zones');
    }
    return {
      disclaimer: data.disclaimer || fallbackDisclaimer,
      zones: data.zones,
      source: 'GEMINI',
    };
  } catch {
    return {
      disclaimer: fallbackDisclaimer,
      zones: ruleZones,
      source: 'SPATIAL_FALLBACK',
    };
  }
}

export async function askEmergencyAssistant(params: {
  question: string;
  language: string;
  locality: string;
  activeContext?: string;
  isOnline: boolean;
}): Promise<{ answer: string; source: 'GEMINI' | 'OFFLINE_PROTOCOL' }> {
  const { question, language, locality, activeContext, isOnline } = params;
  if (!isOnline) {
    return {
      answer: `${offlineSafetyGuide(DisasterCategory.OTHER)}\n\nNote: Offline preparedness guidance shown. Always follow verified local authority instructions.`,
      source: 'OFFLINE_PROTOCOL',
    };
  }
  try {
    const token = await auth.currentUser?.getIdToken();
    const resp = await fetch('/api/ai/assistant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ question, language, locality, activeContext }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = (await resp.json()) as { answer?: string };
    if (!json.answer) throw new Error('Empty answer');
    return { answer: json.answer, source: 'GEMINI' };
  } catch {
    return {
      answer: `${offlineSafetyGuide(DisasterCategory.OTHER)}\n\nNote: Assistant fallback active. Never delay following official local emergency evacuation orders.`,
      source: 'OFFLINE_PROTOCOL',
    };
  }
}

