import {
  DisasterCategory,
  Facility,
  FacilityStatus,
  FacilityType,
  Incident,
  IncidentStatus,
  RescueTeam,
  TeamAvailability,
} from '../types/domain';

const EARTH_RADIUS_KM = 6371.0;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function formatDistance(km: number): string {
  return km < 1.0 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function estimateEtaMinutes(km: number, speedKmh = 38.0): number {
  return Math.max(2, Math.round((km / speedKmh) * 60.0));
}

export interface RankedItem<T> {
  item: T;
  distanceKm: number;
}

export function rankRescueTeams(
  incidentLat: number,
  incidentLon: number,
  category: DisasterCategory,
  teams: RescueTeam[]
): RankedItem<RescueTeam>[] {
  return teams
    .filter((t) => t.availabilityStatus !== TeamAvailability.OFF_DUTY)
    .map((t) => ({
      item: t,
      distanceKm: haversineKm(incidentLat, incidentLon, t.latitude, t.longitude),
    }))
    .sort((a, b) => {
      const aAvail = a.item.availabilityStatus === TeamAvailability.AVAILABLE ? 1 : 0;
      const bAvail = b.item.availabilityStatus === TeamAvailability.AVAILABLE ? 1 : 0;
      if (bAvail !== aAvail) return bAvail - aAvail;

      const capMatch = (team: RescueTeam) =>
        team.capabilities.some((cap) => {
          const upper = cap.toUpperCase();
          return upper.includes(category) || upper.includes('ALL') || upper.includes('MEDICAL');
        })
          ? 1
          : 0;
      const diffCap = capMatch(b.item) - capMatch(a.item);
      if (diffCap !== 0) return diffCap;

      return a.distanceKm - b.distanceKm;
    });
}

export function rankFacilities(
  incidentLat: number,
  incidentLon: number,
  type: FacilityType,
  facilities: Facility[]
): RankedItem<Facility>[] {
  return facilities
    .filter((f) => f.facilityType === type && f.operationalStatus !== FacilityStatus.CLOSED)
    .map((f) => ({
      item: f,
      distanceKm: haversineKm(incidentLat, incidentLon, f.latitude, f.longitude),
    }))
    .sort((a, b) => {
      const aOpen = a.item.availableUnits > 0 ? 1 : 0;
      const bOpen = b.item.availableUnits > 0 ? 1 : 0;
      if (bOpen !== aOpen) return bOpen - aOpen;
      return a.distanceKm - b.distanceKm;
    });
}

export interface IncidentCluster {
  centerLat: number;
  centerLon: number;
  incidents: Incident[];
  maxPriorityScore: number;
}

export function clusterIncidents(incidents: Incident[], radiusKm = 2.0): IncidentCluster[] {
  const active = incidents.filter((i) => i.status !== IncidentStatus.MERGED_DUPLICATE);
  const visited = new Array<boolean>(active.length).fill(false);
  const clusters: IncidentCluster[] = [];

  for (let i = 0; i < active.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const group: Incident[] = [active[i]];
    for (let j = i + 1; j < active.length; j++) {
      if (!visited[j]) {
        const dist = haversineKm(
          active[i].latitude,
          active[i].longitude,
          active[j].latitude,
          active[j].longitude
        );
        if (dist <= radiusKm) {
          visited[j] = true;
          group.push(active[j]);
        }
      }
    }
    const avgLat = group.reduce((acc, g) => acc + g.latitude, 0) / group.length;
    const avgLon = group.reduce((acc, g) => acc + g.longitude, 0) / group.length;
    const maxScore = Math.max(...group.map((g) => g.priorityScore));
    clusters.push({
      centerLat: avgLat,
      centerLon: avgLon,
      incidents: group,
      maxPriorityScore: maxScore,
    });
  }
  return clusters;
}

export function jaccardTextSimilarity(a: string, b: string): number {
  const tokensA = new Set(
    a
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2)
  );
  const tokensB = new Set(
    b
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2)
  );
  if (tokensA.size === 0 || tokensB.size === 0) return 0.0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0.0 : intersection / union;
}

export interface EvacuationRouteOption {
  destinationId: string;
  destinationName: string;
  destinationType: 'SHELTER' | 'HOSPITAL' | 'SAFE_ZONE';
  address: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  etaMinutes: number;
  availableUnits: number | null;
  hazardInterferenceCount: number;
  corridorStatus: 'CLEAR' | 'CAUTION_HAZARDS_NEARBY';
  corridorNote: string;
}

export function recommendEvacuationRoutes(
  originLat: number,
  originLon: number,
  facilities: Facility[],
  hazards: Array<{
    id: string;
    hazardType: string;
    title: string;
    latitude: number;
    longitude: number;
    active: boolean;
  }>
): EvacuationRouteOption[] {
  const blockingHazards = hazards.filter(
    (h) =>
      h.active &&
      (h.hazardType === 'BLOCKED_ROAD' ||
        h.hazardType === 'FLOOD_ZONE' ||
        h.hazardType === 'DAMAGED_INFRASTRUCTURE')
  );

  const safeZoneHazards = hazards.filter((h) => h.active && h.hazardType === 'SAFE_ZONE');

  const candidates: Array<{
    id: string;
    name: string;
    type: 'SHELTER' | 'HOSPITAL' | 'SAFE_ZONE';
    address: string;
    lat: number;
    lon: number;
    units: number | null;
  }> = [
    ...facilities
      .filter((f) => f.operationalStatus !== FacilityStatus.CLOSED && f.availableUnits > 0)
      .map((f) => ({
        id: f.id,
        name: f.name,
        type: f.facilityType === FacilityType.HOSPITAL ? ('HOSPITAL' as const) : ('SHELTER' as const),
        address: f.address,
        lat: f.latitude,
        lon: f.longitude,
        units: f.availableUnits,
      })),
    ...safeZoneHazards.map((z) => ({
      id: z.id,
      name: z.title,
      type: 'SAFE_ZONE' as const,
      address: z.title,
      lat: z.latitude,
      lon: z.longitude,
      units: null,
    })),
  ];

  return candidates
    .map((dest) => {
      const distanceKm = haversineKm(originLat, originLon, dest.lat, dest.lon);
      const midLat = (originLat + dest.lat) / 2;
      const midLon = (originLon + dest.lon) / 2;
      const nearbyBlocks = blockingHazards.filter(
        (bh) =>
          haversineKm(midLat, midLon, bh.latitude, bh.longitude) <= Math.max(1.2, distanceKm * 0.45) ||
          haversineKm(dest.lat, dest.lon, bh.latitude, bh.longitude) <= 0.8
      );
      const corridorStatus: EvacuationRouteOption['corridorStatus'] =
        nearbyBlocks.length > 0 ? 'CAUTION_HAZARDS_NEARBY' : 'CLEAR';
      return {
        destinationId: dest.id,
        destinationName: dest.name,
        destinationType: dest.type,
        address: dest.address,
        latitude: dest.lat,
        longitude: dest.lon,
        distanceKm,
        etaMinutes: estimateEtaMinutes(distanceKm, nearbyBlocks.length > 0 ? 22 : 35),
        availableUnits: dest.units,
        hazardInterferenceCount: nearbyBlocks.length,
        corridorStatus,
        corridorNote:
          nearbyBlocks.length > 0
            ? `${nearbyBlocks.length} active road/flood hazard nearby (${nearbyBlocks[0].title}). Exercise caution or detour.`
            : 'No blocked-road or flood hazards reported along this corridor.',
      };
    })
    .sort((a, b) => {
      if (a.hazardInterferenceCount !== b.hazardInterferenceCount) {
        return a.hazardInterferenceCount - b.hazardInterferenceCount;
      }
      return a.distanceKm - b.distanceKm;
    });
}

