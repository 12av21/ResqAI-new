import {
  DISASTER_CATEGORY_LABELS,
  FACILITY_TYPE_LABELS,
  type Facility,
  type Incident,
  INCIDENT_STATUS_LABELS,
  type RescueTeam,
} from '../types/domain';

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = String(value ?? '');
  if (raw.includes(',') || raw.includes('"') || raw.includes('\n')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function exportIncidentsCsv(incidents: Incident[], filenamePrefix = 'resqai-incidents'): void {
  const headers = [
    'ID',
    'Title',
    'Category',
    'Priority Level',
    'Priority Score',
    'Status',
    'Locality',
    'Address',
    'Latitude',
    'Longitude',
    'Affected People',
    'Assigned Team',
    'AI Source',
    'Created At',
  ];

  const rows = incidents.map((inc) => [
    inc.id,
    inc.title,
    DISASTER_CATEGORY_LABELS[inc.category],
    inc.priorityLevel,
    inc.priorityScore,
    INCIDENT_STATUS_LABELS[inc.status],
    inc.locality,
    inc.address,
    inc.latitude,
    inc.longitude,
    inc.affectedPeople,
    inc.assignedTeamName || 'Unassigned',
    inc.aiSource,
    inc.createdAt?.toDate ? inc.createdAt.toDate().toISOString() : '',
  ]);

  const csvContent = [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportOperationalPdfSummary(params: {
  incidents: Incident[];
  facilities: Facility[];
  teams: RescueTeam[];
}): void {
  const { incidents, facilities, teams } = params;
  const criticalCount = incidents.filter((i) => i.priorityLevel === 'CRITICAL').length;
  const resolvedCount = incidents.filter((i) => i.status === 'RESOLVED').length;
  const totalAffected = incidents.reduce((sum, i) => sum + i.affectedPeople, 0);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const incidentRows = incidents
    .slice(0, 40)
    .map(
      (i) => `
      <tr>
        <td>${escapeHtml(i.title)}</td>
        <td>${escapeHtml(DISASTER_CATEGORY_LABELS[i.category])}</td>
        <td>${escapeHtml(i.priorityLevel)} (${i.priorityScore})</td>
        <td>${escapeHtml(INCIDENT_STATUS_LABELS[i.status])}</td>
        <td>${escapeHtml(i.locality)}</td>
        <td>${i.affectedPeople}</td>
        <td>${escapeHtml(i.assignedTeamName || 'Unassigned')}</td>
      </tr>`
    )
    .join('');

  const facilityRows = facilities
    .map(
      (f) => `
      <tr>
        <td>${escapeHtml(f.name)}</td>
        <td>${escapeHtml(FACILITY_TYPE_LABELS[f.facilityType])}</td>
        <td>${f.availableUnits} / ${f.totalCapacity}</td>
        <td>${escapeHtml(f.operationalStatus)}</td>
      </tr>`
    )
    .join('');

  doc.open();
  doc.write(`
    <!doctype html>
    <html>
      <head>
        <title>ResQAI Operational Situation Report</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 28px; color: #0f172a; }
          h1 { color: #0a223c; margin: 0 0 4px; font-size: 20px; }
          p.meta { color: #475569; font-size: 12px; margin: 0 0 18px; }
          .kpis { display: flex; gap: 16px; margin-bottom: 20px; }
          .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; flex: 1; }
          .kpi .label { font-size: 11px; color: #64748b; text-transform: uppercase; }
          .kpi .val { font-size: 18px; font-weight: bold; color: #0a223c; margin-top: 4px; }
          h2 { font-size: 14px; color: #0a223c; margin: 20px 0 8px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
          th { background: #f1f5f9; }
        </style>
      </head>
      <body>
        <h1>ResQAI Disaster Operations Situation Report</h1>
        <p class="meta">Generated ${new Date().toLocaleString()} · Active Rescue Units: ${teams.length}</p>
        <div class="kpis">
          <div class="kpi"><div class="label">Total Incidents</div><div class="val">${incidents.length}</div></div>
          <div class="kpi"><div class="label">Critical Priority</div><div class="val">${criticalCount}</div></div>
          <div class="kpi"><div class="label">Resolved</div><div class="val">${resolvedCount}</div></div>
          <div class="kpi"><div class="label">Reported Affected</div><div class="val">${totalAffected}</div></div>
        </div>
        <h2>Incident Registry</h2>
        <table>
          <thead><tr><th>Title</th><th>Category</th><th>Priority</th><th>Status</th><th>Locality</th><th>Affected</th><th>Assigned Team</th></tr></thead>
          <tbody>${incidentRows}</tbody>
        </table>
        <h2>Facilities & Capacity</h2>
        <table>
          <thead><tr><th>Facility</th><th>Type</th><th>Available / Total</th><th>Status</th></tr></thead>
          <tbody>${facilityRows}</tbody>
        </table>
      </body>
    </html>
  `);
  doc.close();
  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
  window.setTimeout(() => {
    if (iframe.parentNode) document.body.removeChild(iframe);
  }, 2000);
}
