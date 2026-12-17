// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import {
  clusterIncidents,
  estimateEtaMinutes,
  formatDistance,
  haversineKm,
  jaccardTextSimilarity,
  rankFacilities,
  rankRescueTeams,
  recommendEvacuationRoutes,
} from '../src/lib/geoUtils';
import { MAX_RAW_IMAGE_BYTES, validateImageUpload } from '../src/lib/imageUtils';
import {
  analyzeIncidentWithAi,
  compareMissingPersonWithAi,
  offlineSafetyGuide,
  predictDisasterRiskZones,
} from '../src/lib/resqAiClient';
import {
  DEFAULT_SYSTEM_SETTINGS,
  DisasterCategory,
  type Facility,
  FacilityStatus,
  FacilityType,
  type Incident,
  IncidentStatus,
  PriorityLevel,
  type RescueTeam,
  TeamAvailability,
} from '../src/types/domain';

function makeIncident(overrides: Partial<Incident> = {}): Incident {
  return {
    id: 'inc_1',
    reporterId: 'user_1',
    reporterName: 'Citizen Reporter',
    contactInfo: '+1-555-0100',
    title: 'Bridge Flooding',
    category: DisasterCategory.FLOOD,
    description: 'Water rising rapidly around central bridge with families trapped on roof',
    severityInfo: 'Rising water',
    affectedPeople: 6,
    locality: 'River Ward',
    address: '12 Bridge Rd',
    latitude: 28.6139,
    longitude: 77.209,
    priorityLevel: PriorityLevel.HIGH,
    priorityScore: 72,
    aiSummary: 'Flooding around bridge.',
    aiUrgencyIndicators: ['Rising water'],
    aiConfidence: 0.8,
    aiRecommendationReason: 'Nearest boat unit recommended',
    aiSource: 'FALLBACK_RULES',
    status: IncidentStatus.SUBMITTED,
    verifiedByAuthority: false,
    authorizedUids: ['user_1'],
    idempotencyKey: 'idem_1',
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

function makeTeam(overrides: Partial<RescueTeam> = {}): RescueTeam {
  return {
    id: 'team_1',
    teamName: 'Swiftwater Alpha',
    leaderUid: 'resp_1',
    capabilities: ['FLOOD', 'MEDICAL'],
    memberCount: 6,
    availabilityStatus: TeamAvailability.AVAILABLE,
    latitude: 28.62,
    longitude: 77.21,
    contactChannel: 'TAC-1',
    publicVisible: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

function makeFacility(overrides: Partial<Facility> = {}): Facility {
  return {
    id: 'fac_1',
    name: 'Metro General Hospital',
    facilityType: FacilityType.HOSPITAL,
    address: '100 Care Ave',
    latitude: 28.625,
    longitude: 77.22,
    contactNumber: '911',
    totalCapacity: 100,
    availableUnits: 25,
    emergencyCapabilities: ['TRAUMA'],
    operationalStatus: FacilityStatus.OPEN,
    publicVisible: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

describe('GeoUtils Spatial & Dispatch Engine', () => {
  it('computes Haversine distances, ETA, and formatted strings accurately', () => {
    const zero = haversineKm(28.6139, 77.209, 28.6139, 77.209);
    expect(zero).toBeCloseTo(0, 5);
    expect(formatDistance(0.45)).toBe('450 m');
    expect(formatDistance(3.456)).toBe('3.5 km');
    expect(estimateEtaMinutes(19, 38)).toBe(30);
    expect(estimateEtaMinutes(0.2, 38)).toBe(2);
  });

  it('ranks rescue teams by availability, matching disaster capability, and distance while excluding OFF_DUTY', () => {
    const teams: RescueTeam[] = [
      makeTeam({ id: 'off', teamName: 'Off Duty Unit', availabilityStatus: TeamAvailability.OFF_DUTY }),
      makeTeam({ id: 'dep', teamName: 'Deployed Flood', availabilityStatus: TeamAvailability.DEPLOYED, latitude: 28.614, longitude: 77.209 }),
      makeTeam({ id: 'fire', teamName: 'Fire Only Far', capabilities: ['FIRE'], availabilityStatus: TeamAvailability.AVAILABLE, latitude: 28.615, longitude: 77.209 }),
      makeTeam({ id: 'flood', teamName: 'Flood Spec', capabilities: ['FLOOD'], availabilityStatus: TeamAvailability.AVAILABLE, latitude: 28.63, longitude: 77.22 }),
    ];

    const ranked = rankRescueTeams(28.6139, 77.209, DisasterCategory.FLOOD, teams);
    expect(ranked.map((r) => r.item.id)).toEqual(['flood', 'fire', 'dep']);
  });

  it('ranks facilities excluding CLOSED and prioritizing open capacity', () => {
    const facs: Facility[] = [
      makeFacility({ id: 'closed', operationalStatus: FacilityStatus.CLOSED, availableUnits: 50 }),
      makeFacility({ id: 'full', operationalStatus: FacilityStatus.FULL, availableUnits: 0, latitude: 28.614, longitude: 77.209 }),
      makeFacility({ id: 'open_far', availableUnits: 10, latitude: 28.65, longitude: 77.25 }),
      makeFacility({ id: 'open_near', availableUnits: 5, latitude: 28.615, longitude: 77.21 }),
    ];

    const ranked = rankFacilities(28.6139, 77.209, FacilityType.HOSPITAL, facs);
    expect(ranked.map((r) => r.item.id)).toEqual(['open_near', 'open_far', 'full']);
  });

  it('clusters nearby active incidents and ignores MERGED_DUPLICATE', () => {
    const incidents = [
      makeIncident({ id: 'a', latitude: 28.6139, longitude: 77.209, priorityScore: 60 }),
      makeIncident({ id: 'b', latitude: 28.6145, longitude: 77.2095, priorityScore: 90 }),
      makeIncident({ id: 'dup', latitude: 28.614, longitude: 77.209, status: IncidentStatus.MERGED_DUPLICATE }),
      makeIncident({ id: 'far', latitude: 28.75, longitude: 77.35, priorityScore: 50 }),
    ];

    const clusters = clusterIncidents(incidents, 2.0);
    expect(clusters).toHaveLength(2);
    expect(clusters[0].incidents.map((i) => i.id)).toEqual(['a', 'b']);
    expect(clusters[0].maxPriorityScore).toBe(90);
  });

  it('recommends clear evacuation corridors before hazard-impacted routes', () => {
    const shelters = [
      makeFacility({
        id: 'near_blocked',
        name: 'North Shelter',
        facilityType: FacilityType.SHELTER,
        latitude: 28.62,
        longitude: 77.21,
      }),
      makeFacility({
        id: 'south_clear',
        name: 'South Highground Shelter',
        facilityType: FacilityType.SHELTER,
        latitude: 28.58,
        longitude: 77.19,
      }),
    ];
    const hazards = [
      {
        id: 'haz_1',
        hazardType: 'BLOCKED_ROAD',
        title: 'Fallen Bridge Northbound',
        latitude: 28.617,
        longitude: 77.2095,
        active: true,
      },
    ];

    const routes = recommendEvacuationRoutes(28.6139, 77.209, shelters, hazards);
    expect(routes[0].destinationId).toBe('south_clear');
    expect(routes[0].corridorStatus).toBe('CLEAR');
    expect(routes[1].destinationId).toBe('near_blocked');
    expect(routes[1].corridorStatus).toBe('CAUTION_HAZARDS_NEARBY');
  });
});

describe('AI Triage Fallback, Duplicate Detection & Missing-Person Helpers', () => {
  it('scores critical incidents deterministically and detects 1.5km duplicates offline', async () => {
    const existing = makeIncident({
      id: 'inc_existing',
      title: 'Bridge Collapse',
      category: DisasterCategory.BUILDING_COLLAPSE,
      description: 'Four workers trapped inside collapsed concrete stairwell with gas leak',
      latitude: 28.614,
      longitude: 77.209,
    });

    const result = await analyzeIncidentWithAi({
      title: 'Concrete Stairwell Collapse',
      selectedCategory: DisasterCategory.BUILDING_COLLAPSE,
      description: 'People trapped inside collapsed concrete stairwell, urgent gas leak smell',
      severityInfo: 'CRITICAL trapped unconscious',
      affectedPeople: 22,
      locality: 'Central Sector',
      latitude: 28.6142,
      longitude: 77.2092,
      activeIncidents: [existing],
      teams: [makeTeam()],
      facilities: [makeFacility()],
      settings: DEFAULT_SYSTEM_SETTINGS,
      isOnline: false,
    });

    expect(result.aiSource).toBe('FALLBACK_RULES');
    expect(result.priorityLevel).toBe(PriorityLevel.CRITICAL);
    expect(result.priorityScore).toBeGreaterThanOrEqual(DEFAULT_SYSTEM_SETTINGS.criticalThreshold);
    expect(result.possibleDuplicateOfId).toBe('inc_existing');
    expect(result.recommendedTeamId).toBe('team_1');
  });

  it('requires human verification in missing-person fallback comparison', async () => {
    const cmp = await compareMissingPersonWithAi({
      personName: 'Aarav Rao',
      physicalDescription: 'Blue jacket white sneakers backpack scar on left hand',
      candidateNotes: 'Found adult wearing blue jacket and white sneakers carrying backpack',
      isOnline: false,
    });
    expect(cmp.usedGemini).toBe(false);
    expect(cmp.similarityScore).toBeGreaterThan(0.2);
    expect(cmp.candidateSummary.toLowerCase()).toContain('human authority verification required');
  });

  it('includes explicit non-forecast disclaimer in risk zone prediction fallback', async () => {
    const res = await predictDisasterRiskZones({
      incidents: [makeIncident({ locality: 'Delta Ward', priorityScore: 88 })],
      hazards: [],
      isOnline: false,
    });
    expect(res.source).toBe('SPATIAL_FALLBACK');
    expect(res.disclaimer.toLowerCase()).toContain('not an official meteorological forecast');
    expect(res.zones[0].locality).toBe('Delta Ward');
    expect(res.zones[0].riskLevel).toBe('HIGH');
  });

  it('provides non-empty offline safety protocols for every DisasterCategory and Jaccard similarity', () => {
    for (const cat of Object.values(DisasterCategory)) {
      expect(offlineSafetyGuide(cat).length).toBeGreaterThan(40);
    }
    expect(jaccardTextSimilarity('flood water bridge', 'bridge water rising')).toBeGreaterThan(0.3);
  });
});

describe('Firestore Security Rules Structural Verification', () => {
  const rulesText = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');

  it('denies access by default and enforces role/ownership invariants across core collections', () => {
    expect(rulesText).toContain('match /{document=**} {\n      allow read, write: if false;');
    expect(rulesText).toContain("request.auth.token.email.lower() == 'adarshverma7376@gmail.com'");
    expect(rulesText).toContain("(incoming().role == 'CITIZEN' || isBootstrappedAdmin())");
    expect(rulesText).toContain("match /audit_logs/{logId}");
    expect(rulesText).toContain("allow update, delete: if false;");
    expect(rulesText).toContain("incoming().status == 'SUBMITTED'");
    expect(rulesText).toContain("incoming().verifiedByAuthority == false");
  });
});

describe('Image Upload Validation', () => {
  it('accepts valid JPEG/PNG/WebP uploads within size bounds and rejects unsafe or oversized files', () => {
    expect(validateImageUpload({ type: 'image/jpeg', size: 250_000 })).toBeNull();
    expect(validateImageUpload({ type: 'image/png', size: 512_000 })).toBeNull();
    expect(validateImageUpload({ type: 'image/webp', size: 120_000 })).toBeNull();

    expect(validateImageUpload({ type: 'image/svg+xml', size: 1024 })).toContain('Unsupported image format');
    expect(validateImageUpload({ type: 'text/html', size: 500 })).toContain('Unsupported image format');
    expect(validateImageUpload({ type: 'image/jpeg', size: 0 })).toContain('empty');
    expect(validateImageUpload({ type: 'image/jpeg', size: MAX_RAW_IMAGE_BYTES + 1 })).toContain('10 MB');
  });
});
