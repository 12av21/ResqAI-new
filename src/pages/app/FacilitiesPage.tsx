import React, { useMemo, useState } from 'react';
import { AlertTriangle, Building2, PackagePlus, Phone, Plus } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { FacilityStatusLabel } from '../../components/StatusChips';
import { useResQ } from '../../context/ResQContext';
import { formatDistance, haversineKm } from '../../lib/geoUtils';
import {
  FACILITY_STATUS_LABELS,
  FACILITY_TYPE_LABELS,
  FacilityStatus,
  FacilityType,
  PriorityLevel,
  SUPPLY_RESOURCE_LABELS,
  type SupplyResourceType,
  UserRole,
} from '../../types/domain';

export const FacilitiesPage: React.FC = () => {
  const {
    userProfile,
    userLat,
    userLon,
    facilities,
    supplyRequests,
    upsertFacility,
    requestSupplies,
    setSupplyStatus,
  } = useResQ();

  const canManage =
    userProfile?.role === UserRole.AUTHORITY || userProfile?.role === UserRole.ADMIN;
  const canRequestSupply =
    userProfile?.role === UserRole.RESPONDER ||
    userProfile?.role === UserRole.AUTHORITY ||
    userProfile?.role === UserRole.ADMIN;

  const [typeFilter, setTypeFilter] = useState<'ALL' | FacilityType>('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add / Edit facility form
  const [editId, setEditId] = useState('');
  const [name, setName] = useState('');
  const [facType, setFacType] = useState<FacilityType>(FacilityType.HOSPITAL);
  const [address, setAddress] = useState('');
  const [contact, setContact] = useState('');
  const [totalCap, setTotalCap] = useState(120);
  const [availUnits, setAvailUnits] = useState(40);
  const [opStatus, setOpStatus] = useState<FacilityStatus>(FacilityStatus.OPEN);
  const [capsRaw, setCapsRaw] = useState('TRAUMA, EMERGENCY, TRIAGE');

  // Supply request form
  const [resType, setResType] = useState<SupplyResourceType>('MEDICAL_EQUIPMENT');
  const [itemName, setItemName] = useState('');
  const [qty, setQty] = useState(10);
  const [unit, setUnit] = useState('units');
  const [locality, setLocality] = useState('');
  const [urgency, setUrgency] = useState<PriorityLevel>(PriorityLevel.HIGH);

  const sortedFacilities = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return facilities
      .filter((f) => {
        if (typeFilter !== 'ALL' && f.facilityType !== typeFilter) return false;
        if (
          q &&
          !f.name.toLowerCase().includes(q) &&
          !f.address.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((f) => ({
        facility: f,
        distanceKm: haversineKm(userLat, userLon, f.latitude, f.longitude),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [facilities, searchQ, typeFilter, userLat, userLon]);

  const startEdit = (f: (typeof facilities)[number]) => {
    setEditId(f.id);
    setName(f.name);
    setFacType(f.facilityType);
    setAddress(f.address);
    setContact(f.contactNumber);
    setTotalCap(f.totalCapacity);
    setAvailUnits(f.availableUnits);
    setOpStatus(f.operationalStatus);
    setCapsRaw(f.emergencyCapabilities.join(', '));
    setShowAddForm(true);
  };

  const resetFacilityForm = () => {
    setEditId('');
    setName('');
    setAddress('');
    setContact('');
    setTotalCap(120);
    setAvailUnits(40);
    setOpStatus(FacilityStatus.OPEN);
    setCapsRaw('TRAUMA, EMERGENCY, TRIAGE');
    setShowAddForm(false);
  };

  const handleSaveFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !address.trim()) return;
    await upsertFacility({
      id: editId,
      name: name.trim(),
      facilityType: facType,
      address: address.trim(),
      latitude: userLat,
      longitude: userLon,
      contactNumber: contact.trim() || '+1-800-555-0199',
      totalCapacity: Math.max(1, totalCap),
      availableUnits: Math.max(0, Math.min(totalCap, availUnits)),
      emergencyCapabilities: capsRaw
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      operationalStatus: opStatus,
      publicVisible: true,
    });
    resetFacilityForm();
  };

  const handleSupplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemName.trim() || !locality.trim()) return;
    await requestSupplies({
      resourceType: resType,
      itemName: itemName.trim(),
      quantity: qty,
      unit: unit.trim() || 'units',
      locality: locality.trim(),
      urgency,
    });
    setItemName('');
  };

  return (
    <AppShell
      title="Hospitals, Shelters & Supply Logistics"
      subtitle="Live capacity tracking sorted by distance from your GPS, shortage alerts, and supply coordination"
    >
      {/* Search, Filter & Add */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search hospital, shelter, or address..."
            className="w-full sm:w-64 px-3 py-2 rounded-lg border border-slate-300 text-xs"
          />
          <div className="flex gap-1.5">
            {(['ALL', FacilityType.HOSPITAL, FacilityType.SHELTER] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                  typeFilter === t
                    ? 'bg-[#0A223C] text-white border-[#0A223C]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t === 'ALL' ? 'All Facilities' : FACILITY_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              if (showAddForm) resetFacilityForm();
              else setShowAddForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D92D20] text-white text-xs font-bold hover:bg-[#B42318] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddForm ? 'Close Form' : 'Register Facility'}
          </button>
        )}
      </div>

      {canManage && showAddForm && (
        <form
          onSubmit={(e) => void handleSaveFacility(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 mb-6 space-y-4"
        >
          <h2 className="font-display font-bold text-base text-[#0A223C]">
            {editId ? 'Update Facility Record' : 'Register New Hospital or Shelter'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Facility Name *"
              className="px-3 py-2 rounded-lg border border-slate-300"
            />
            <select
              value={facType}
              onChange={(e) => setFacType(e.target.value as FacilityType)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value={FacilityType.HOSPITAL}>Hospital</option>
              <option value={FacilityType.SHELTER}>Shelter</option>
            </select>
            <select
              value={opStatus}
              onChange={(e) => setOpStatus(e.target.value as FacilityStatus)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
            >
              {Object.entries(FACILITY_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street Address *"
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300"
            />
            <input
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Dispatch Phone Number"
              className="px-3 py-2 rounded-lg border border-slate-300"
            />
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Available Units
              </label>
              <input
                type="number"
                min={0}
                value={availUnits}
                onChange={(e) => setAvailUnits(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Total Capacity
              </label>
              <input
                type="number"
                min={1}
                value={totalCap}
                onChange={(e) => setTotalCap(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Capabilities (Comma-separated)
              </label>
              <input
                type="text"
                value={capsRaw}
                onChange={(e) => setCapsRaw(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0A223C] text-white text-xs font-semibold hover:bg-[#102E52] cursor-pointer"
            >
              Save Facility
            </button>
            <button
              type="button"
              onClick={resetFacilityForm}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Facility Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {sortedFacilities.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="font-display font-bold text-base text-[#0A223C]">No Facilities Found</p>
            <p className="text-xs text-slate-500">
              Authority Command or Admins can register or seed regional hospitals and shelters.
            </p>
          </div>
        ) : (
          sortedFacilities.map(({ facility, distanceKm }) => {
            const occupancyRatio =
              facility.totalCapacity > 0
                ? facility.availableUnits / facility.totalCapacity
                : 0;
            const lowCapacityAlert = occupancyRatio < 0.2;
            return (
              <div
                key={facility.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {FACILITY_TYPE_LABELS[facility.facilityType]}
                    </span>
                    <FacilityStatusLabel status={facility.operationalStatus} />
                  </div>
                  <h3 className="font-display font-bold text-base text-[#0A223C]">
                    {facility.name}
                  </h3>
                  <p className="text-xs text-slate-600">{facility.address}</p>

                  {lowCapacityAlert && (
                    <div className="p-2 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-[11px] font-semibold text-[#B42318] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Low Capacity Warning (&lt;20% remaining)
                    </div>
                  )}

                  <div className="pt-1">
                    <div className="flex justify-between text-xs font-semibold text-[#0A223C] tabular-nums mb-1">
                      <span>
                        {facility.availableUnits} / {facility.totalCapacity} available
                      </span>
                      <span>{formatDistance(distanceKm)}</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${lowCapacityAlert ? 'bg-[#D92D20]' : 'bg-[#067647]'}`}
                        style={{
                          width: `${Math.min(100, Math.round(occupancyRatio * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {facility.emergencyCapabilities.length > 0 && (
                    <p className="text-[11px] text-slate-500 pt-1">
                      Capabilities: {facility.emergencyCapabilities.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1 text-slate-600">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {facility.contactNumber}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => startEdit(facility)}
                      className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Update Capacity
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Supply & Equipment Requests Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canRequestSupply && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display font-bold text-base text-[#0A223C] flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-[#D92D20]" />
              Submit Logistics / Supply Request
            </h2>
            <form onSubmit={(e) => void handleSupplySubmit(e)} className="space-y-3 text-xs">
              <select
                value={resType}
                onChange={(e) => setResType(e.target.value as SupplyResourceType)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
              >
                {Object.entries(SUPPLY_RESOURCE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Item / Equipment (e.g., Portable Generators)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  className="px-3 py-2 rounded-lg border border-slate-300 tabular-nums"
                />
                <input
                  type="text"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Unit"
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  placeholder="Facility / District *"
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as PriorityLevel)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white"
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
                className="w-full py-2.5 rounded-lg bg-[#0A223C] text-white font-semibold hover:bg-[#102E52] cursor-pointer"
              >
                Dispatch Supply Request
              </button>
            </form>
          </div>
        )}

        <div
          className={`${canRequestSupply ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-xl p-6 space-y-3`}
        >
          <h2 className="font-display font-bold text-base text-[#0A223C]">
            Active Relief Supply Requests ({supplyRequests.length})
          </h2>
          {supplyRequests.length === 0 ? (
            <p className="text-xs text-slate-500">No supply requests submitted yet.</p>
          ) : (
            <div className="space-y-2.5">
              {supplyRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#0A223C]">
                      {req.itemName} · {req.quantity} {req.unit}
                    </p>
                    <p className="text-slate-600">
                      {SUPPLY_RESOURCE_LABELS[req.resourceType]} · {req.locality} · Urgency:{' '}
                      {req.urgency}
                    </p>
                  </div>
                  {canManage ? (
                    <select
                      value={req.status}
                      onChange={(e) =>
                        void setSupplyStatus(req.id, e.target.value as typeof req.status)
                      }
                      className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold"
                    >
                      <option value="REQUESTED">REQUESTED</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="DISPATCHED">DISPATCHED</option>
                      <option value="DELIVERED">DELIVERED</option>
                    </select>
                  ) : (
                    <span className="px-2.5 py-1 rounded border border-slate-200 bg-white font-bold text-[#0A223C]">
                      {req.status}
                    </span>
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
