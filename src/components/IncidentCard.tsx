import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ChevronRight, MapPin, Users } from 'lucide-react';
import { DISASTER_CATEGORY_LABELS, type Incident } from '../types/domain';
import { formatDistance } from '../lib/geoUtils';
import { formatTimestamp, IncidentStatusLabel, PriorityLabel } from './StatusChips';

interface IncidentCardProps {
  incident: Incident;
  distanceKm?: number | null;
}

export const IncidentCard: React.FC<IncidentCardProps> = ({ incident, distanceKm }) => {
  return (
    <Link
      to={`/incidents/${incident.id}`}
      className="block bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-[#0A223C]/40 transition-colors group"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
        <div className="flex flex-wrap items-center gap-2">
          <PriorityLabel level={incident.priorityLevel} score={incident.priorityScore} />
          <IncidentStatusLabel status={incident.status} />
          <span className="text-xs font-semibold text-slate-600">
            {DISASTER_CATEGORY_LABELS[incident.category]}
          </span>
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          {formatTimestamp(incident.createdAt)}
        </span>
      </div>

      <h3 className="font-display font-bold text-base text-[#0A223C] group-hover:text-[#D92D20] transition-colors mb-1">
        {incident.title}
      </h3>
      <p className="text-sm text-slate-600 line-clamp-2 mb-3">
        {incident.aiSummary || incident.description}
      </p>

      {incident.possibleDuplicateOfId && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-[#FFFAEB] border border-[#FEDF89] flex items-center gap-2 text-xs text-[#B54708]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">
            Possible duplicate flagged: {incident.duplicateSimilarityNote || incident.possibleDuplicateOfId}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            {incident.locality}
            {typeof distanceKm === 'number' ? ` · ${formatDistance(distanceKm)}` : ''}
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            {incident.affectedPeople} affected
          </span>
          {incident.assignedTeamName && (
            <span className="font-semibold text-[#0A223C]">
              Team: {incident.assignedTeamName}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 font-semibold text-[#0A223C]">
          Inspect <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </Link>
  );
};
