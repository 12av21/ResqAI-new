import type { Timestamp } from 'firebase/firestore';

export enum UserRole {
  CITIZEN = 'CITIZEN',
  RESPONDER = 'RESPONDER',
  AUTHORITY = 'AUTHORITY',
  ADMIN = 'ADMIN',
}

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.CITIZEN]: 'Citizen',
  [UserRole.RESPONDER]: 'Responder',
  [UserRole.AUTHORITY]: 'Authority',
  [UserRole.ADMIN]: 'Admin',
};

export function parseUserRole(raw?: string | null): UserRole {
  const upper = (raw ?? '').toUpperCase();
  if (upper in UserRole) return upper as UserRole;
  return UserRole.CITIZEN;
}

export enum DisasterCategory {
  FLOOD = 'FLOOD',
  EARTHQUAKE = 'EARTHQUAKE',
  LANDSLIDE = 'LANDSLIDE',
  CYCLONE = 'CYCLONE',
  FIRE = 'FIRE',
  BUILDING_COLLAPSE = 'BUILDING_COLLAPSE',
  INDUSTRIAL = 'INDUSTRIAL',
  OTHER = 'OTHER',
}

export const DISASTER_CATEGORY_LABELS: Record<DisasterCategory, string> = {
  [DisasterCategory.FLOOD]: 'Flood',
  [DisasterCategory.EARTHQUAKE]: 'Earthquake',
  [DisasterCategory.LANDSLIDE]: 'Landslide',
  [DisasterCategory.CYCLONE]: 'Cyclone',
  [DisasterCategory.FIRE]: 'Fire Accident',
  [DisasterCategory.BUILDING_COLLAPSE]: 'Building Collapse',
  [DisasterCategory.INDUSTRIAL]: 'Industrial Accident',
  [DisasterCategory.OTHER]: 'Other Emergency',
};

export function parseDisasterCategory(raw?: string | null): DisasterCategory {
  const upper = (raw ?? '').toUpperCase();
  if (upper in DisasterCategory) return upper as DisasterCategory;
  return DisasterCategory.OTHER;
}

export enum PriorityLevel {
  CRITICAL = 'CRITICAL',
  HIGH = 'HIGH',
  MEDIUM = 'MEDIUM',
  LOW = 'LOW',
}

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  [PriorityLevel.CRITICAL]: 'Critical',
  [PriorityLevel.HIGH]: 'High',
  [PriorityLevel.MEDIUM]: 'Medium',
  [PriorityLevel.LOW]: 'Low',
};

export function parsePriorityLevel(raw?: string | null): PriorityLevel {
  const upper = (raw ?? '').toUpperCase();
  if (upper in PriorityLevel) return upper as PriorityLevel;
  return PriorityLevel.MEDIUM;
}

export enum IncidentStatus {
  SUBMITTED = 'SUBMITTED',
  VERIFIED = 'VERIFIED',
  DISPATCHED = 'DISPATCHED',
  EN_ROUTE = 'EN_ROUTE',
  RESCUE_IN_PROGRESS = 'RESCUE_IN_PROGRESS',
  RESOLVED = 'RESOLVED',
  MERGED_DUPLICATE = 'MERGED_DUPLICATE',
  REJECTED = 'REJECTED',
}

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
  [IncidentStatus.SUBMITTED]: 'Submitted',
  [IncidentStatus.VERIFIED]: 'Verified',
  [IncidentStatus.DISPATCHED]: 'Dispatched',
  [IncidentStatus.EN_ROUTE]: 'En Route',
  [IncidentStatus.RESCUE_IN_PROGRESS]: 'Rescue In Progress',
  [IncidentStatus.RESOLVED]: 'Resolved',
  [IncidentStatus.MERGED_DUPLICATE]: 'Merged Duplicate',
  [IncidentStatus.REJECTED]: 'Rejected',
};

export function parseIncidentStatus(raw?: string | null): IncidentStatus {
  const upper = (raw ?? '').toUpperCase();
  if (upper in IncidentStatus) return upper as IncidentStatus;
  return IncidentStatus.SUBMITTED;
}

export enum TeamAvailability {
  AVAILABLE = 'AVAILABLE',
  DEPLOYED = 'DEPLOYED',
  OFF_DUTY = 'OFF_DUTY',
}

export const TEAM_AVAILABILITY_LABELS: Record<TeamAvailability, string> = {
  [TeamAvailability.AVAILABLE]: 'Available',
  [TeamAvailability.DEPLOYED]: 'Deployed',
  [TeamAvailability.OFF_DUTY]: 'Off Duty',
};

export function parseTeamAvailability(raw?: string | null): TeamAvailability {
  const upper = (raw ?? '').toUpperCase();
  if (upper in TeamAvailability) return upper as TeamAvailability;
  return TeamAvailability.AVAILABLE;
}

export enum FacilityType {
  HOSPITAL = 'HOSPITAL',
  SHELTER = 'SHELTER',
}

export const FACILITY_TYPE_LABELS: Record<FacilityType, string> = {
  [FacilityType.HOSPITAL]: 'Hospital',
  [FacilityType.SHELTER]: 'Shelter',
};

export enum FacilityStatus {
  OPEN = 'OPEN',
  LIMITED = 'LIMITED',
  FULL = 'FULL',
  CLOSED = 'CLOSED',
}

export const FACILITY_STATUS_LABELS: Record<FacilityStatus, string> = {
  [FacilityStatus.OPEN]: 'Open',
  [FacilityStatus.LIMITED]: 'Limited',
  [FacilityStatus.FULL]: 'Full',
  [FacilityStatus.CLOSED]: 'Closed',
};

export enum MissingStatus {
  MISSING = 'MISSING',
  CANDIDATE_FOUND = 'CANDIDATE_FOUND',
  VERIFIED_FOUND = 'VERIFIED_FOUND',
}

export const MISSING_STATUS_LABELS: Record<MissingStatus, string> = {
  [MissingStatus.MISSING]: 'Missing',
  [MissingStatus.CANDIDATE_FOUND]: 'Candidate Match',
  [MissingStatus.VERIFIED_FOUND]: 'Verified Found',
};

export interface UserProfile {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  department?: string | null;
  region?: string | null;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Incident {
  id: string;
  reporterId: string;
  reporterName: string;
  contactInfo: string;
  title: string;
  category: DisasterCategory;
  description: string;
  severityInfo: string;
  affectedPeople: number;
  locality: string;
  address: string;
  latitude: number;
  longitude: number;
  evidenceBase64?: string | null;
  evidenceLabel?: string | null;
  priorityLevel: PriorityLevel;
  priorityScore: number;
  aiSummary: string;
  aiUrgencyIndicators: string[];
  aiConfidence: number;
  aiRecommendedHospitalId?: string | null;
  aiRecommendedShelterId?: string | null;
  aiRecommendedTeamId?: string | null;
  aiRecommendationReason: string;
  aiSource: 'GEMINI' | 'FALLBACK_RULES';
  possibleDuplicateOfId?: string | null;
  duplicateSimilarityNote?: string | null;
  status: IncidentStatus;
  verifiedByAuthority: boolean;
  overrideReason?: string | null;
  assignedTeamId?: string | null;
  assignedTeamName?: string | null;
  assignedResponderId?: string | null;
  recommendedHospitalId?: string | null;
  recommendedShelterId?: string | null;
  authorizedUids: string[];
  idempotencyKey: string;
  rescueReport?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface IncidentUpdate {
  id: string;
  incidentId: string;
  reporterId: string;
  authorizedUids: string[];
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  message: string;
  statusSnapshot: string;
  createdAt?: Timestamp | null;
}

export interface RescueTeam {
  id: string;
  teamName: string;
  leaderUid: string;
  capabilities: string[];
  memberCount: number;
  availabilityStatus: TeamAvailability;
  latitude: number;
  longitude: number;
  currentIncidentId?: string | null;
  contactChannel: string;
  publicVisible: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Facility {
  id: string;
  name: string;
  facilityType: FacilityType;
  address: string;
  latitude: number;
  longitude: number;
  contactNumber: string;
  totalCapacity: number;
  availableUnits: number;
  emergencyCapabilities: string[];
  operationalStatus: FacilityStatus;
  publicVisible: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MissingPerson {
  id: string;
  reporterId: string;
  fullName: string;
  age: number;
  gender: string;
  physicalDescription: string;
  lastKnownLocation: string;
  latitude: number;
  longitude: number;
  photoBase64?: string | null;
  status: MissingStatus;
  aiCandidateSummary?: string | null;
  aiSimilarityScore?: number | null;
  verificationNote?: string | null;
  verifiedByUid?: string | null;
  publicVisible: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: Timestamp | null;
}

export interface SystemSettings {
  id: string;
  criticalThreshold: number;
  highThreshold: number;
  mediumThreshold: number;
  autoDuplicateCheck: boolean;
  geminiTriageEnabled: boolean;
  maintenanceMode: boolean;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  id: 'global',
  criticalThreshold: 80,
  highThreshold: 55,
  mediumThreshold: 30,
  autoDuplicateCheck: true,
  geminiTriageEnabled: true,
  maintenanceMode: false,
  updatedBy: '',
};

export interface OfflineSosRecord {
  idempotencyKey: string;
  reporterId: string;
  reporterName: string;
  contactInfo: string;
  title: string;
  category: DisasterCategory;
  description: string;
  severityInfo: string;
  affectedPeople: number;
  locality: string;
  address: string;
  latitude: number;
  longitude: number;
  evidenceBase64?: string | null;
  evidenceLabel?: string | null;
  syncStatus: 'PENDING_LOCAL' | 'SYNCING' | 'SYNC_FAILED';
  retryCount: number;
  lastError?: string | null;
  createdAtMillis: number;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO' | 'SUCCESS';
  timestampMillis: number;
  linkTo: string;
  read: boolean;
}

export type HazardType =
  | 'BLOCKED_ROAD'
  | 'FLOOD_ZONE'
  | 'DAMAGED_INFRASTRUCTURE'
  | 'SAFE_ZONE';

export const HAZARD_TYPE_LABELS: Record<HazardType, string> = {
  BLOCKED_ROAD: 'Blocked Road',
  FLOOD_ZONE: 'Flood-Affected Area',
  DAMAGED_INFRASTRUCTURE: 'Damaged Infrastructure',
  SAFE_ZONE: 'Designated Safe Zone',
};

export interface HazardReport {
  id: string;
  reporterId: string;
  reporterName: string;
  hazardType: HazardType;
  title: string;
  description: string;
  locality: string;
  latitude: number;
  longitude: number;
  severity: PriorityLevel;
  verifiedByAuthority: boolean;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EmergencyBroadcast {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  message: string;
  targetLocality: string;
  severity: 'CRITICAL' | 'WARNING' | 'ADVISORY';
  language: string;
  active: boolean;
  createdAt?: Timestamp | null;
}

export type VolunteerAvailability = 'AVAILABLE' | 'BUSY' | 'OFFLINE';

export interface VolunteerProfile {
  id: string;
  userId: string;
  displayName: string;
  contactPhone: string;
  locality: string;
  latitude: number;
  longitude: number;
  skills: string[];
  availability: VolunteerAvailability;
  verifiedByAuthority: boolean;
  assignedTask?: string | null;
  lastCheckInNote?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type SupplyResourceType =
  | 'FOOD_WATER'
  | 'MEDICAL_EQUIPMENT'
  | 'RESCUE_EQUIPMENT'
  | 'AMBULANCE_VEHICLE'
  | 'FUEL_POWER';

export const SUPPLY_RESOURCE_LABELS: Record<SupplyResourceType, string> = {
  FOOD_WATER: 'Food & Drinking Water',
  MEDICAL_EQUIPMENT: 'Medical Equipment',
  RESCUE_EQUIPMENT: 'Rescue Gear & Boats',
  AMBULANCE_VEHICLE: 'Ambulance / Rescue Vehicle',
  FUEL_POWER: 'Fuel & Backup Generators',
};

export type SupplyRequestStatus = 'REQUESTED' | 'APPROVED' | 'DISPATCHED' | 'DELIVERED';

export interface SupplyRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterRole: UserRole;
  resourceType: SupplyResourceType;
  itemName: string;
  quantity: number;
  unit: string;
  locality: string;
  urgency: PriorityLevel;
  status: SupplyRequestStatus;
  notes?: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SafetyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email?: string | null;
  createdAt?: Timestamp | null;
}

export interface RiskZoneEstimate {
  locality: string;
  hazardType: string;
  riskLevel: 'HIGH' | 'ELEVATED' | 'MODERATE' | 'LOW';
  rationale: string;
  earlyWarningAction: string;
}

