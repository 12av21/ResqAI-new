package com.example.ui.components

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.automirrored.filled.MergeType
import androidx.compose.material.icons.filled.Directions
import androidx.compose.material.icons.filled.LocalHospital
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.GeoUtils
import com.example.core.ImageUtils
import com.example.data.model.Facility
import com.example.data.model.FacilityType
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.PriorityLevel
import com.example.data.model.RescueTeam
import com.example.data.model.UserRole
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.PriorityCritical
import com.example.ui.theme.PriorityHigh
import com.example.ui.theme.PriorityLow
import com.example.ui.theme.PriorityMedium
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StatusWarning
import com.example.ui.viewmodel.ResQViewModel
import java.text.SimpleDateFormat
import java.util.Locale

@Composable
fun NetworkSyncBanner(
    isOnline: Boolean,
    pendingQueueCount: Int,
    onSyncNow: () -> Unit,
    modifier: Modifier = Modifier
) {
    val bgColor = when {
        !isOnline -> MaterialTheme.colorScheme.errorContainer
        pendingQueueCount > 0 -> Color(0xFFFEF3C7)
        else -> Color(0xFFDCFCE7)
    }
    val fgColor = when {
        !isOnline -> MaterialTheme.colorScheme.onErrorContainer
        pendingQueueCount > 0 -> Color(0xFF92400E)
        else -> Color(0xFF14532D)
    }
    Surface(
        color = bgColor,
        shape = MaterialTheme.shapes.medium,
        modifier = modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.weight(1f)
            ) {
                Icon(
                    imageVector = if (isOnline) Icons.Filled.CloudDone else Icons.Filled.CloudOff,
                    contentDescription = if (isOnline) "Online" else "Offline",
                    tint = fgColor,
                    modifier = Modifier.size(18.dp)
                )
                Column {
                    Text(
                        text = if (isOnline) "Live Command Sync Active" else "Offline Resilient Mode",
                        style = MaterialTheme.typography.labelLarge,
                        color = fgColor,
                        fontWeight = FontWeight.Bold
                    )
                    if (pendingQueueCount > 0) {
                        Text(
                            text = "$pendingQueueCount report(s) saved locally awaiting server confirmation",
                            style = MaterialTheme.typography.bodySmall,
                            color = fgColor
                        )
                    }
                }
            }
            if (isOnline && pendingQueueCount > 0) {
                TextButton(
                    onClick = onSyncNow,
                    modifier = Modifier.testTag("sync_offline_queue_button")
                ) {
                    Icon(Icons.Filled.Sync, contentDescription = "Sync now", tint = fgColor, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Sync", color = fgColor, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

fun priorityColor(priority: PriorityLevel): Color = when (priority) {
    PriorityLevel.CRITICAL -> PriorityCritical
    PriorityLevel.HIGH -> PriorityHigh
    PriorityLevel.MEDIUM -> PriorityMedium
    PriorityLevel.LOW -> PriorityLow
}

fun statusColor(status: IncidentStatus): Color = when (status) {
    IncidentStatus.SUBMITTED -> StatusWarning
    IncidentStatus.VERIFIED -> PriorityMedium
    IncidentStatus.DISPATCHED, IncidentStatus.EN_ROUTE, IncidentStatus.RESCUE_IN_PROGRESS -> NavyPrimary
    IncidentStatus.RESOLVED -> StatusSuccess
    IncidentStatus.MERGED_DUPLICATE, IncidentStatus.REJECTED -> Color(0xFF64748B)
}

@Composable
fun PriorityBadge(priority: PriorityLevel, score: Long? = null) {
    val color = priorityColor(priority)
    Surface(
        color = color.copy(alpha = 0.14f),
        shape = RoundedCornerShape(8.dp)
    ) {
        Text(
            text = if (score != null) "${priority.label.uppercase()} • $score" else priority.label.uppercase(),
            style = MaterialTheme.typography.labelSmall,
            color = color,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}

@Composable
fun StatusPill(status: IncidentStatus) {
    val color = statusColor(status)
    Surface(
        color = color.copy(alpha = 0.14f),
        shape = RoundedCornerShape(8.dp)
    ) {
        Text(
            text = status.label,
            style = MaterialTheme.typography.labelSmall,
            color = color,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}

@Composable
fun KpiMetricCard(
    label: String,
    value: String,
    icon: ImageVector,
    accentColor: Color,
    modifier: Modifier = Modifier
) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accentColor,
                    modifier = Modifier.size(18.dp)
                )
            }
            Text(
                text = value,
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun EmptyStateCard(
    icon: ImageVector,
    title: String,
    subtitle: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(36.dp)
            )
            Text(text = title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            if (actionLabel != null && onAction != null) {
                Button(onClick = onAction) {
                    Text(actionLabel)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun IncidentDetailSheet(
    incident: Incident,
    role: UserRole,
    teams: List<RescueTeam>,
    facilities: List<Facility>,
    viewModel: ResQViewModel,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val updates by viewModel.observeIncidentUpdates(incident.id)
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val dateFormat = remember { SimpleDateFormat("MMM d, HH:mm", Locale.getDefault()) }

    val rankedTeams = remember(incident, teams) { viewModel.rankTeamsForIncident(incident, teams) }
    val rankedHospitals = remember(incident, facilities) {
        GeoUtils.rankFacilities(incident.latitude, incident.longitude, FacilityType.HOSPITAL, facilities)
    }
    val rankedShelters = remember(incident, facilities) {
        GeoUtils.rankFacilities(incident.latitude, incident.longitude, FacilityType.SHELTER, facilities)
    }

    var selectedTeam by remember(incident.id) {
        mutableStateOf(
            teams.firstOrNull { it.id == incident.assignedTeamId }
                ?: teams.firstOrNull { it.id == incident.aiRecommendedTeamId }
                ?: rankedTeams.firstOrNull()?.first
        )
    }
    var selectedHospitalId by remember(incident.id) {
        mutableStateOf(incident.recommendedHospitalId ?: rankedHospitals.firstOrNull()?.first?.id)
    }
    var selectedShelterId by remember(incident.id) {
        mutableStateOf(incident.recommendedShelterId ?: rankedShelters.firstOrNull()?.first?.id)
    }
    var overridePriority by remember(incident.id) { mutableStateOf(incident.parsedPriority) }
    var overrideReason by remember(incident.id) { mutableStateOf("") }
    var responderNotes by remember(incident.id) { mutableStateOf(incident.rescueReport.orEmpty()) }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                PriorityBadge(incident.parsedPriority, incident.priorityScore)
                StatusPill(incident.parsedStatus)
            }

            Text(text = incident.title, style = MaterialTheme.typography.headlineSmall)
            Text(
                text = "ID: ${incident.id} • ${incident.parsedCategory.label} • ${incident.affectedPeople} affected",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Text(text = incident.description, style = MaterialTheme.typography.bodyLarge)

            val bitmap = remember(incident.evidenceBase64) { ImageUtils.decodeBase64ToBitmap(incident.evidenceBase64) }
            if (bitmap != null) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = incident.evidenceLabel ?: "Incident evidence photo",
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(170.dp)
                        .clip(MaterialTheme.shapes.medium),
                    contentScale = ContentScale.Crop
                )
            }

            // Location & Directions
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(text = "${incident.locality} — ${incident.address}", style = MaterialTheme.typography.titleSmall)
                        Text(
                            text = String.format(Locale.US, "GPS: %.5f, %.5f", incident.latitude, incident.longitude),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    OutlinedButton(
                        onClick = {
                            val uri = Uri.parse("geo:${incident.latitude},${incident.longitude}?q=${incident.latitude},${incident.longitude}(${Uri.encode(incident.title)})")
                            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
                        },
                        modifier = Modifier.testTag("get_directions_button")
                    ) {
                        Icon(Icons.Filled.Directions, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Directions")
                    }
                }
            }

            // AI Intelligence Panel
            Surface(
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Filled.Psychology, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                        Text(
                            text = if (incident.aiSource == "GEMINI") "Gemini AI Incident Intelligence" else "Deterministic Rule Intelligence",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    Text(text = incident.aiSummary, style = MaterialTheme.typography.bodyMedium)
                    if (incident.aiUrgencyIndicators.isNotEmpty()) {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            incident.aiUrgencyIndicators.forEach { tag ->
                                AssistChip(onClick = {}, label = { Text(tag, style = MaterialTheme.typography.labelSmall) })
                            }
                        }
                    }
                    Text(
                        text = "Decision Support (${(incident.aiConfidence * 100).toInt()}% confidence): ${incident.aiRecommendationReason}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            if (!incident.possibleDuplicateOfId.isNullOrBlank()) {
                Surface(
                    color = EmergencyRed.copy(alpha = 0.12f),
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Filled.Warning, contentDescription = null, tint = EmergencyRed)
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Possible Duplicate Detected", style = MaterialTheme.typography.titleSmall, color = EmergencyRed)
                            Text(
                                text = incident.duplicateSimilarityNote ?: "Matches incident ${incident.possibleDuplicateOfId}",
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                    }
                }
            }

            // Authority / Admin Dispatch & Override Controls
            if ((role == UserRole.AUTHORITY || role == UserRole.ADMIN) &&
                incident.parsedStatus !in listOf(IncidentStatus.RESOLVED, IncidentStatus.MERGED_DUPLICATE, IncidentStatus.REJECTED)
            ) {
                HorizontalDivider()
                Text("Authority Verification & Dispatch", style = MaterialTheme.typography.titleMedium)

                Text("Priority Override (optional)", style = MaterialTheme.typography.labelMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PriorityLevel.entries.forEach { level ->
                        FilterChip(
                            selected = overridePriority == level,
                            onClick = { overridePriority = level },
                            label = { Text(level.label) }
                        )
                    }
                }
                OutlinedTextField(
                    value = overrideReason,
                    onValueChange = { overrideReason = it },
                    label = { Text("Authority Decision / Override Reason") },
                    placeholder = { Text("Required if overriding AI priority") },
                    modifier = Modifier.fillMaxWidth()
                )

                Text("Assign Rescue Team", style = MaterialTheme.typography.labelMedium)
                if (rankedTeams.isEmpty()) {
                    Text("No rescue teams registered yet.", style = MaterialTheme.typography.bodySmall)
                } else {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        rankedTeams.take(4).forEach { (team, distKm) ->
                            FilterChip(
                                selected = selectedTeam?.id == team.id,
                                onClick = { selectedTeam = team },
                                label = { Text("${team.teamName} (${GeoUtils.formatDistance(distKm)})") }
                            )
                        }
                    }
                }

                Text("Hospital & Shelter Assignment", style = MaterialTheme.typography.labelMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    rankedHospitals.take(2).forEach { (fac, dist) ->
                        FilterChip(
                            selected = selectedHospitalId == fac.id,
                            onClick = { selectedHospitalId = fac.id },
                            leadingIcon = { Icon(Icons.Filled.LocalHospital, contentDescription = null, modifier = Modifier.size(16.dp)) },
                            label = { Text("${fac.name} (${fac.availableUnits} beds, ${GeoUtils.formatDistance(dist)})") }
                        )
                    }
                    rankedShelters.take(2).forEach { (fac, dist) ->
                        FilterChip(
                            selected = selectedShelterId == fac.id,
                            onClick = { selectedShelterId = fac.id },
                            leadingIcon = { Icon(Icons.Filled.Shield, contentDescription = null, modifier = Modifier.size(16.dp)) },
                            label = { Text("${fac.name} (${fac.availableUnits} spots, ${GeoUtils.formatDistance(dist)})") }
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Button(
                        onClick = {
                            val scoreOverride = if (overridePriority != incident.parsedPriority) {
                                when (overridePriority) {
                                    PriorityLevel.CRITICAL -> 90L
                                    PriorityLevel.HIGH -> 70L
                                    PriorityLevel.MEDIUM -> 45L
                                    PriorityLevel.LOW -> 20L
                                }
                            } else null
                            viewModel.verifyAndDispatchIncident(
                                incident = incident,
                                newStatus = if (selectedTeam != null) IncidentStatus.DISPATCHED else IncidentStatus.VERIFIED,
                                overridePriority = if (overridePriority != incident.parsedPriority) overridePriority else null,
                                overrideScore = scoreOverride,
                                overrideReason = overrideReason.takeIf { it.isNotBlank() },
                                team = selectedTeam,
                                hospitalId = selectedHospitalId,
                                shelterId = selectedShelterId
                            )
                            onDismiss()
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = NavyPrimary),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("dispatch_team_button")
                    ) {
                        Icon(Icons.Filled.CheckCircle, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (selectedTeam != null) "Verify & Dispatch" else "Verify SOS")
                    }

                    if (!incident.possibleDuplicateOfId.isNullOrBlank()) {
                        OutlinedButton(
                            onClick = {
                                viewModel.verifyAndDispatchIncident(
                                    incident = incident,
                                    newStatus = IncidentStatus.MERGED_DUPLICATE,
                                    overridePriority = null,
                                    overrideScore = null,
                                    overrideReason = overrideReason.ifBlank { "Verified duplicate of ${incident.possibleDuplicateOfId}" },
                                    team = null,
                                    hospitalId = null,
                                    shelterId = null,
                                    mergeDuplicateIntoId = incident.possibleDuplicateOfId
                                )
                                onDismiss()
                            },
                            modifier = Modifier.testTag("merge_duplicate_button")
                        ) {
                            Icon(Icons.AutoMirrored.Filled.MergeType, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Merge Dup")
                        }
                    }
                }
            }

            // Responder Mission Controls
            if ((role == UserRole.RESPONDER || role == UserRole.ADMIN) &&
                incident.parsedStatus in listOf(IncidentStatus.DISPATCHED, IncidentStatus.EN_ROUTE, IncidentStatus.RESCUE_IN_PROGRESS)
            ) {
                HorizontalDivider()
                Text("Responder Mission Execution", style = MaterialTheme.typography.titleMedium)
                OutlinedTextField(
                    value = responderNotes,
                    onValueChange = { responderNotes = it },
                    label = { Text("Field Rescue Report / Situation Notes") },
                    modifier = Modifier.fillMaxWidth()
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            viewModel.updateResponderMission(incident, IncidentStatus.EN_ROUTE, responderNotes)
                            onDismiss()
                        },
                        modifier = Modifier.testTag("responder_en_route_button")
                    ) { Text("Mark En Route") }
                    Button(
                        onClick = {
                            viewModel.updateResponderMission(incident, IncidentStatus.RESCUE_IN_PROGRESS, responderNotes)
                            onDismiss()
                        },
                        modifier = Modifier.testTag("responder_in_progress_button")
                    ) { Text("Rescue Active") }
                    Button(
                        onClick = {
                            viewModel.updateResponderMission(incident, IncidentStatus.RESOLVED, responderNotes)
                            onDismiss()
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = StatusSuccess),
                        modifier = Modifier.testTag("responder_resolved_button")
                    ) { Text("Mark Resolved") }
                }
            }

            // Timeline Updates
            HorizontalDivider()
            Text("Live Dispatch & Rescue Timeline", style = MaterialTheme.typography.titleMedium)
            if (updates.isEmpty()) {
                Text(
                    text = "Awaiting timeline updates...",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                updates.forEach { upd ->
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                        shape = MaterialTheme.shapes.small,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text("${upd.authorName} (${upd.authorRole})", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                                Text(
                                    text = upd.createdAt?.toDate()?.let { dateFormat.format(it) } ?: "Just now",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Spacer(Modifier.height(2.dp))
                            Text(upd.message, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}
