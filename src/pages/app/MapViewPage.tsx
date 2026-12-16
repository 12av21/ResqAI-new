import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Crosshair,
  Layers,
  Navigation,
  ShieldAlert,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { PriorityLabel } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import {
  clusterIncidents,
  formatDistance,
  recommendEvacuationRoutes,
} from '../../lib/geoUtils';
import {
  DISASTER_CATEGORY_LABELS,
  DisasterCategory,
  FacilityType,
  HAZARD_TYPE_LABELS,
  type HazardType,
  IncidentStatus,
  PriorityLevel,
  TeamAvailability,
  UserRole,
} from '../../types/domain';

export const MapViewPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get('focus');

  const {
    effectiveRole,
    userLat,
    userLon,
    detectCurrentLocation,
    myIncidents,
    assignedIncidents,
    allIncidents,
    rescueTeams,
    facilities,
    hazardReports,
    reportHazard,
  } = useResQ();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [showClusters, setShowClusters] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showTeams, setShowTeams] = useState(true);
  const [showFacilities, setShowFacilities] = useState(true);
  const [showHazards, setShowHazards] = useState(true);
  const [showEvacVectors, setShowEvacVectors] = useState(true);

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [localityFilter, setLocalityFilter] = useState<string>('ALL');

  // Hazard report quick form
  const [hazType, setHazType] = useState<HazardType>('BLOCKED_ROAD');
  const [hazTitle, setHazTitle] = useState('');
  const [hazLocality, setHazLocality] = useState('');
  const [hazSeverity, setHazSeverity] = useState<PriorityLevel>(PriorityLevel.HIGH);

  const baseIncidents = useMemo(() => {
    const merged = new Map<string, (typeof allIncidents)[number]>();
    const source =
      effectiveRole === UserRole.AUTHORITY || effectiveRole === UserRole.ADMIN
        ? allIncidents
        : effectiveRole === UserRole.RESPONDER
          ? [...assignedIncidents, ...myIncidents]
          : myIncidents;
    for (const item of source) {
      if (item.status !== IncidentStatus.MERGED_DUPLICATE) merged.set(item.id, item);
    }
    return Array.from(merged.values());
  }, [allIncidents, assignedIncidents, effectiveRole, myIncidents]);

  const localities = useMemo(
    () => Array.from(new Set(baseIncidents.map((i) => i.locality).filter(Boolean))).sort(),
    [baseIncidents]
  );

  const visibleIncidents = useMemo(() => {
    return baseIncidents.filter((inc) => {
      if (categoryFilter !== 'ALL' && inc.category !== categoryFilter) return false;
      if (priorityFilter !== 'ALL' && inc.priorityLevel !== priorityFilter) return false;
      if (localityFilter !== 'ALL' && inc.locality !== localityFilter) return false;
      return true;
    });
  }, [baseIncidents, categoryFilter, localityFilter, priorityFilter]);

  const clusters = useMemo(() => clusterIncidents(visibleIncidents, 1.8), [visibleIncidents]);
  const evacRoutes = useMemo(
    () => recommendEvacuationRoutes(userLat, userLon, facilities, hazardReports),
    [facilities, hazardReports, userLat, userLon]
  );

  const focusedIncident = useMemo(
    () => visibleIncidents.find((i) => i.id === focusId) ?? null,
    [focusId, visibleIncidents]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialLat = focusedIncident?.latitude ?? userLat;
    const initialLon = focusedIncident?.longitude ?? userLon;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLon],
      zoom: focusedIncident ? 14 : 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-center when focus query param matches an incident
  useEffect(() => {
    if (!mapRef.current || !focusedIncident) return;
    mapRef.current.setView([focusedIncident.latitude, focusedIncident.longitude], 14);
  }, [focusedIncident]);

  // Render live geospatial layers
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // User location marker
    L.circleMarker([userLat, userLon], {
      radius: 7,
      color: '#0A223C',
      fillColor: '#2563EB',
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup('<strong>Your Current Location</strong>')
      .addTo(group);

    // Heatmap density circles
    if (showHeatmap) {
      for (const inc of visibleIncidents) {
        const radiusMeters = 250 + inc.priorityScore * 6;
        const fill =
          inc.priorityLevel === PriorityLevel.CRITICAL
            ? '#D92D20'
            : inc.priorityLevel === PriorityLevel.HIGH
              ? '#F79009'
              : '#2563EB';
        L.circle([inc.latitude, inc.longitude], {
          radius: radiusMeters,
          color: fill,
          weight: 1,
          fillColor: fill,
          fillOpacity: 0.16,
        }).addTo(group);
      }
    }

    // Incident markers or 1.8 km clusters
    if (showClusters) {
      for (const cl of clusters) {
        if (cl.incidents.length > 1) {
          const color = cl.maxPriorityScore >= 80 ? '#D92D20' : '#B54708';
          L.circleMarker([cl.centerLat, cl.centerLon], {
            radius: 16,
            color: '#FFFFFF',
            weight: 2,
            fillColor: color,
            fillOpacity: 0.92,
          })
            .bindPopup(
              `<strong>${cl.incidents.length} Clustered Incidents</strong><br/>Max Priority: ${cl.maxPriorityScore}/100<br/>${cl.incidents
                .slice(0, 3)
                .map((i) => `• ${i.title}`)
                .join('<br/>')}`
            )
            .addTo(group);
        } else {
          const inc = cl.incidents[0];
          const color =
            inc.priorityLevel === PriorityLevel.CRITICAL
              ? '#D92D20'
              : inc.priorityLevel === PriorityLevel.HIGH
                ? '#F79009'
                : '#1D4ED8';
          L.circleMarker([inc.latitude, inc.longitude], {
            radius: 9,
            color: '#FFFFFF',
            weight: 2,
            fillColor: color,
            fillOpacity: 0.95,
          })
            .bindPopup(
              `<strong>${inc.title}</strong><br/>Priority: ${inc.priorityLevel} (${inc.priorityScore})<br/>Status: ${inc.status}<br/>${inc.locality}`
            )
            .addTo(group);
        }
      }
    } else {
      for (const inc of visibleIncidents) {
        const color =
          inc.priorityLevel === PriorityLevel.CRITICAL
            ? '#D92D20'
            : inc.priorityLevel === PriorityLevel.HIGH
              ? '#F79009'
              : '#1D4ED8';
        L.circleMarker([inc.latitude, inc.longitude], {
          radius: 9,
          color: '#FFFFFF',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindPopup(`<strong>${inc.title}</strong><br/>${inc.priorityLevel} · ${inc.locality}`)
          .addTo(group);
      }
    }

    // Rescue team pins
    if (showTeams) {
      for (const t of rescueTeams) {
        const color =
          t.availabilityStatus === TeamAvailability.AVAILABLE ? '#067647' : '#B54708';
        L.circleMarker([t.latitude, t.longitude], {
          radius: 8,
          color: '#0A223C',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<strong>Team: ${t.teamName}</strong><br/>${t.availabilityStatus} · ${t.memberCount} members<br/>Channel: ${t.contactChannel}`
          )
          .addTo(group);
      }
    }

    // Hospital & Shelter pins
    if (showFacilities) {
      for (const f of facilities) {
        const color = f.facilityType === FacilityType.HOSPITAL ? '#0A223C' : '#0E9384';
        L.circleMarker([f.latitude, f.longitude], {
          radius: 8,
          color: '#FFFFFF',
          weight: 2,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindPopup(
            `<strong>${f.name}</strong> (${f.facilityType})<br/>Available: ${f.availableUnits}/${f.totalCapacity}<br/>${f.address}`
          )
          .addTo(group);
      }
    }

    // Blocked road, flood zone & safe zone pins
    if (showHazards) {
      for (const h of hazardReports.filter((x) => x.active)) {
        const isSafe = h.hazardType === 'SAFE_ZONE';
        const color = isSafe ? '#067647' : '#B42318';
        L.circle([h.latitude, h.longitude], {
          radius: isSafe ? 320 : 420,
          color,
          weight: 2,
          dashArray: isSafe ? undefined : '5,5',
          fillColor: color,
          fillOpacity: 0.18,
        })
          .bindPopup(
            `<strong>${HAZARD_TYPE_LABELS[h.hazardType]}: ${h.title}</strong><br/>${h.locality}${h.verifiedByAuthority ? ' (Verified)' : ''}`
          )
          .addTo(group);
      }
    }

    // Evacuation corridor vector lines to top 2 recommended clear destinations
    if (showEvacVectors) {
      for (const route of evacRoutes.slice(0, 2)) {
        L.polyline(
          [
            [userLat, userLon],
            [route.latitude, route.longitude],
          ],
          {
            color: route.corridorStatus === 'CLEAR' ? '#067647' : '#B54708',
            weight: 3,
            dashArray: '8, 6',
          }
        )
          .bindPopup(
            `<strong>Evacuation Route -> ${route.destinationName}</strong><br/>${formatDistance(route.distanceKm)} · ~${route.etaMinutes} min<br/>${route.corridorNote}`
          )
          .addTo(group);
      }
    }
  }, [
    clusters,
    evacRoutes,
    facilities,
    hazardReports,
    rescueTeams,
    showClusters,
    showEvacVectors,
    showFacilities,
    showHazards,
    showHeatmap,
    showTeams,
    userLat,
    userLon,
    visibleIncidents,
  ]);

  const handleRecenter = async () => {
    await detectCurrentLocation();
    mapRef.current?.setView([userLat, userLon], 13);
  };

  const handleHazardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hazTitle.trim() || !hazLocality.trim()) return;
    await reportHazard({
      hazardType: hazType,
      title: hazTitle,
      description: `Reported from Live Map at ${userLat.toFixed(4)}, ${userLon.toFixed(4)}`,
      locality: hazLocality,
      latitude: userLat,
      longitude: userLon,
      severity: hazSeverity,
    });
    setHazTitle('');
  };

  return (
    <AppShell
      title="Geospatial Live Operations Map"
      subtitle="Live incident clusters, heatmap density, blocked roads, rescue teams, and safe evacuation corridors"
    >
      {/* Filters & Layer Toggles */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Layers className="w-4 h-4 text-[#D92D20]" />
            {[
              { label: '1.8 km Clusters', val: showClusters, set: setShowClusters },
              { label: 'Heatmap', val: showHeatmap, set: setShowHeatmap },
              { label: 'Rescue Teams', val: showTeams, set: setShowTeams },
              { label: 'Hospitals & Shelters', val: showFacilities, set: setShowFacilities },
              { label: 'Flood & Road Hazards', val: showHazards, set: setShowHazards },
              { label: 'Evacuation Corridors', val: showEvacVectors, set: setShowEvacVectors },
            ].map((tog) => (
              <button
                key={tog.label}
                type="button"
                onClick={() => tog.set(!tog.val)}
                className={`px-2.5 py-1.5 rounded-lg font-semibold border transition-colors cursor-pointer ${
                  tog.val
                    ? 'bg-[#0A223C] text-white border-[#0A223C]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {tog.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void handleRecenter()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D92D20] text-white text-xs font-semibold hover:bg-[#B42318] cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Center My GPS
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Disaster Categories</option>
            {Object.values(DisasterCategory).map((c) => (
              <option key={c} value={c}>
                {DISASTER_CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Priority Levels</option>
            {Object.values(PriorityLevel).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={localityFilter}
            onChange={(e) => setLocalityFilter(e.target.value)}
            className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
          >
            <option value="ALL">All Districts / Localities</option>
            {localities.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Map + Right Evacuation & Hazard Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-[#0A223C] border border-slate-200 rounded-xl overflow-hidden">
            <div ref={mapContainerRef} className="w-full h-[460px] z-10" />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap gap-4 text-[11px] font-semibold text-slate-700">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#D92D20] inline-block" /> Critical SOS
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#F79009] inline-block" /> High SOS
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#067647] inline-block" /> Available Rescue Team / Safe Zone
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#0A223C] inline-block" /> Hospital
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-[#0E9384] inline-block" /> Shelter
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full border-2 border-dashed border-[#B42318] inline-block" /> Blocked Road / Flood Zone
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 space-y-5">
          {/* Evacuation Recommendations */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <Navigation className="w-4 h-4 text-[#067647]" />
              Recommended Evacuation Corridors
            </h2>
            {evacRoutes.length === 0 ? (
              <p className="text-xs text-slate-500">
                No open shelters or safe zones available in database yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {evacRoutes.slice(0, 4).map((r) => (
                  <div
                    key={r.destinationId}
                    onClick={() => mapRef.current?.setView([r.latitude, r.longitude], 14)}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#0A223C] cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0A223C]">{r.destinationName}</span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          r.corridorStatus === 'CLEAR'
                            ? 'bg-[#ECFDF3] text-[#067647]'
                            : 'bg-[#FFFAEB] text-[#B54708]'
                        }`}
                      >
                        {r.corridorStatus === 'CLEAR' ? 'CLEAR' : 'CAUTION'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 tabular-nums">
                      {r.destinationType} · {formatDistance(r.distanceKm)} (~{r.etaMinutes} min)
                      {r.availableUnits !== null ? ` · ${r.availableUnits} capacity` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500">{r.corridorNote}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Hazard Report */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B54708]" />
              Report Blocked Road / Flood Hazard
            </h2>
            <form onSubmit={(e) => void handleHazardSubmit(e)} className="space-y-2.5 text-xs">
              <select
                value={hazType}
                onChange={(e) => setHazType(e.target.value as HazardType)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
              >
                {Object.entries(HAZARD_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={hazTitle}
                onChange={(e) => setHazTitle(e.target.value)}
                placeholder="Hazard location / street (e.g., Bridge Out on Oak St)"
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={hazLocality}
                  onChange={(e) => setHazLocality(e.target.value)}
                  placeholder="Locality *"
                  className="px-2.5 py-2 rounded-lg border border-slate-300"
                />
                <select
                  value={hazSeverity}
                  onChange={(e) => setHazSeverity(e.target.value as PriorityLevel)}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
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
                className="w-full py-2 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] cursor-pointer"
              >
                Pin Hazard at Current GPS
              </button>
            </form>
          </div>

          {/* Visible Incidents Quick List */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
            <h2 className="font-display font-bold text-sm text-[#0A223C] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#D92D20]" />
              Plotted Incidents ({visibleIncidents.length})
            </h2>
            <div className="max-h-56 overflow-y-auto space-y-2">
              {visibleIncidents.slice(0, 12).map((inc) => (
                <div
                  key={inc.id}
                  onClick={() => mapRef.current?.setView([inc.latitude, inc.longitude], 14)}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#0A223C] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <PriorityLabel level={inc.priorityLevel} score={inc.priorityScore} />
                    <Link
                      to={`/incidents/${inc.id}`}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Inspect
                    </Link>
                  </div>
                  <p className="text-xs font-bold text-[#0A223C] truncate">{inc.title}</p>
                  <p className="text-[11px] text-slate-500 truncate">{inc.locality}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
