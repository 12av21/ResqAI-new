import React from 'react';
import type { Timestamp } from 'firebase/firestore';
import {
  FACILITY_STATUS_LABELS,
  FacilityStatus,
  INCIDENT_STATUS_LABELS,
  IncidentStatus,
  MISSING_STATUS_LABELS,
  MissingStatus,
  PRIORITY_LABELS,
  PriorityLevel,
  TEAM_AVAILABILITY_LABELS,
  TeamAvailability,
} from '../types/domain';

export function formatTimestamp(ts?: Timestamp | null, fallbackMillis?: number): string {
  const millis = ts?.toMillis?.() ?? fallbackMillis;
  if (!millis) return 'Just now';
  return new Date(millis).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const PriorityLabel: React.FC<{ level: PriorityLevel; score?: number }> = ({
  level,
  score,
}) => {
  const colorMap: Record<PriorityLevel, string> = {
    [PriorityLevel.CRITICAL]: 'text-[#B42318] bg-[#FEF3F2] border-[#FECDCA]',
    [PriorityLevel.HIGH]: 'text-[#B54708] bg-[#FFFAEB] border-[#FEDF89]',
    [PriorityLevel.MEDIUM]: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
    [PriorityLevel.LOW]: 'text-[#067647] bg-[#ECFDF3] border-[#ABEFC6]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider border tabular-nums ${colorMap[level]}`}
    >
      {PRIORITY_LABELS[level]}
      {typeof score === 'number' ? ` · ${score}` : ''}
    </span>
  );
};

export const IncidentStatusLabel: React.FC<{ status: IncidentStatus }> = ({ status }) => {
  const colorMap: Record<IncidentStatus, string> = {
    [IncidentStatus.SUBMITTED]: 'text-slate-700 bg-slate-100 border-slate-200',
    [IncidentStatus.VERIFIED]: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
    [IncidentStatus.DISPATCHED]: 'text-[#B54708] bg-[#FFFAEB] border-[#FEDF89]',
    [IncidentStatus.EN_ROUTE]: 'text-[#B54708] bg-[#FFFAEB] border-[#FEDF89]',
    [IncidentStatus.RESCUE_IN_PROGRESS]: 'text-[#B42318] bg-[#FEF3F2] border-[#FECDCA]',
    [IncidentStatus.RESOLVED]: 'text-[#067647] bg-[#ECFDF3] border-[#ABEFC6]',
    [IncidentStatus.MERGED_DUPLICATE]: 'text-slate-500 bg-slate-100 border-slate-200',
    [IncidentStatus.REJECTED]: 'text-slate-500 bg-slate-100 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${colorMap[status]}`}
    >
      {INCIDENT_STATUS_LABELS[status]}
    </span>
  );
};

export const TeamAvailabilityLabel: React.FC<{ status: TeamAvailability }> = ({ status }) => {
  const colorMap: Record<TeamAvailability, string> = {
    [TeamAvailability.AVAILABLE]: 'text-[#067647] bg-[#ECFDF3] border-[#ABEFC6]',
    [TeamAvailability.DEPLOYED]: 'text-[#B54708] bg-[#FFFAEB] border-[#FEDF89]',
    [TeamAvailability.OFF_DUTY]: 'text-slate-600 bg-slate-100 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${colorMap[status]}`}
    >
      {TEAM_AVAILABILITY_LABELS[status]}
    </span>
  );
};

export const FacilityStatusLabel: React.FC<{ status: FacilityStatus }> = ({ status }) => {
  const colorMap: Record<FacilityStatus, string> = {
    [FacilityStatus.OPEN]: 'text-[#067647] bg-[#ECFDF3] border-[#ABEFC6]',
    [FacilityStatus.LIMITED]: 'text-[#B54708] bg-[#FFFAEB] border-[#FEDF89]',
    [FacilityStatus.FULL]: 'text-[#B42318] bg-[#FEF3F2] border-[#FECDCA]',
    [FacilityStatus.CLOSED]: 'text-slate-600 bg-slate-100 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${colorMap[status]}`}
    >
      {FACILITY_STATUS_LABELS[status]}
    </span>
  );
};

export const MissingStatusLabel: React.FC<{ status: MissingStatus }> = ({ status }) => {
  const colorMap: Record<MissingStatus, string> = {
    [MissingStatus.MISSING]: 'text-[#B42318] bg-[#FEF3F2] border-[#FECDCA]',
    [MissingStatus.CANDIDATE_FOUND]: 'text-[#B54708] bg-[#FFFAEB] border-[#FEDF89]',
    [MissingStatus.VERIFIED_FOUND]: 'text-[#067647] bg-[#ECFDF3] border-[#ABEFC6]',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${colorMap[status]}`}
    >
      {MISSING_STATUS_LABELS[status]}
    </span>
  );
};
