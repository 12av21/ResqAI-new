package com.example.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.DirectionsRun
import androidx.compose.material.icons.filled.BuildCircle
import androidx.compose.material.icons.filled.CrisisAlert
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.LocalHospital
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.model.Facility
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.PriorityLevel
import com.example.data.model.RescueTeam
import com.example.data.model.TeamAvailability
import com.example.data.model.UserRole
import com.example.ui.components.EmptyStateCard
import com.example.ui.components.IncidentDetailSheet
import com.example.ui.components.KpiMetricCard
import com.example.ui.components.NetworkSyncBanner
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.PriorityCritical
import com.example.ui.theme.PriorityHigh
import com.example.ui.theme.PriorityLow
import com.example.ui.theme.PriorityMedium
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StatusWarning
import com.example.ui.viewmodel.ResQViewModel
import com.example.ui.viewmodel.UiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AuthorityWorkspace(
    viewModel: ResQViewModel,
    role: UserRole,
    incidentsState: UiState<List<Incident>>,
    teams: List<RescueTeam>,
    facilities: List<Facility>
) {
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val offlineQueue by viewModel.offlineQueue.collectAsStateWithLifecycle()

    var searchQuery by remember { mutableStateOf("") }
    var statusFilter by remember { mutableStateOf<IncidentStatus?>(null) }
    var selectedIncident by remember { mutableStateOf<Incident?>(null) }

    val incidents = (incidentsState as? UiState.Success)?.data.orEmpty()
    val criticalCount = incidents.count { it.parsedPriority == PriorityLevel.CRITICAL && it.parsedStatus != IncidentStatus.RESOLVED }
    val pendingVerification = incidents.count { !it.verifiedByAuthority && it.parsedStatus == IncidentStatus.SUBMITTED }
    val activeOps = incidents.count { it.parsedStatus in listOf(IncidentStatus.DISPATCHED, IncidentStatus.EN_ROUTE, IncidentStatus.RESCUE_IN_PROGRESS) }
    val availableTeams = teams.count { it.parsedAvailability == TeamAvailability.AVAILABLE }

    val filtered = remember(incidents, searchQuery, statusFilter) {
        incidents.filter { inc ->
            (statusFilter == null || inc.parsedStatus == statusFilter) &&
                (searchQuery.isBlank() ||
                    inc.title.contains(searchQuery, ignoreCase = true) ||
                    inc.locality.contains(searchQuery, ignoreCase = true) ||
                    inc.category.contains(searchQuery, ignoreCase = true))
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            NetworkSyncBanner(
                isOnline = isOnline,
                pendingQueueCount = offlineQueue.size,
                onSyncNow = { viewModel.syncOfflineQueue() }
            )
        }

        // KPI Grid
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    KpiMetricCard(
                        label = "Total Incidents",
                        value = incidents.size.toString(),
                        icon = Icons.Filled.CrisisAlert,
                        accentColor = NavyPrimary,
                        modifier = Modifier.weight(1f)
                    )
                    KpiMetricCard(
                        label = "Critical Active",
                        value = criticalCount.toString(),
                        icon = Icons.Filled.Warning,
                        accentColor = EmergencyRed,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    KpiMetricCard(
                        label = "Pending Verify",
                        value = pendingVerification.toString(),
                        icon = Icons.Filled.VerifiedUser,
                        accentColor = StatusWarning,
                        modifier = Modifier.weight(1f)
                    )
                    KpiMetricCard(
                        label = "Teams Ready / Ops",
                        value = "$availableTeams / $activeOps",
                        icon = Icons.Filled.Groups,
                        accentColor = StatusSuccess,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Priority Distribution Chart
        item {
            PriorityDistributionCard(incidents)
        }

        // Quick Infrastructure Setup if empty
        if (facilities.isEmpty() || teams.isEmpty()) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Regional Resources Not Configured", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(
                            "Initialize regional hospitals, shelters, and rescue units around your current GPS coordinate to power AI geospatial dispatch.",
                            style = MaterialTheme.typography.bodySmall
                        )
                        Button(
                            onClick = { viewModel.initializeRegionalInfrastructure() },
                            modifier = Modifier.testTag("init_infrastructure_button")
                        ) {
                            Icon(Icons.Filled.BuildCircle, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Initialize Regional Facilities & Teams")
                        }
                    }
                }
            }
        }

        // Search & Status Filters
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    label = { Text("Search incidents by title, locality, category") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        null to "All",
                        IncidentStatus.SUBMITTED to "Pending",
                        IncidentStatus.DISPATCHED to "Dispatched",
                        IncidentStatus.RESCUE_IN_PROGRESS to "Active",
                        IncidentStatus.RESOLVED to "Resolved"
                    ).forEach { (st, label) ->
                        FilterChip(
                            selected = statusFilter == st,
                            onClick = { statusFilter = st },
                            label = { Text(label) }
                        )
                    }
                }
            }
        }

        if (filtered.isEmpty()) {
            item {
                EmptyStateCard(
                    icon = Icons.Filled.LocalHospital,
                    title = "No matching incidents",
                    subtitle = "Incoming citizen SOS reports and AI-triaged alerts appear here in real time."
                )
            }
        } else {
            items(filtered, key = { it.id }) { inc ->
                IncidentSummaryCard(
                    incident = inc,
                    onClick = { selectedIncident = inc }
                )
            }
        }
    }

    if (selectedIncident != null) {
        IncidentDetailSheet(
            incident = selectedIncident!!,
            role = role,
            teams = teams,
            facilities = facilities,
            viewModel = viewModel,
            onDismiss = { selectedIncident = null }
        )
    }
}

@Composable
private fun PriorityDistributionCard(incidents: List<Incident>) {
    val critical = incidents.count { it.parsedPriority == PriorityLevel.CRITICAL }
    val high = incidents.count { it.parsedPriority == PriorityLevel.HIGH }
    val medium = incidents.count { it.parsedPriority == PriorityLevel.MEDIUM }
    val low = incidents.count { it.parsedPriority == PriorityLevel.LOW }
    val maxVal = maxOf(critical, high, medium, low, 1)

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Incident Priority Distribution", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp)
            ) {
                val items = listOf(
                    critical to PriorityCritical,
                    high to PriorityHigh,
                    medium to PriorityMedium,
                    low to PriorityLow
                )
                val barHeight = 10.dp.toPx()
                val gap = 6.dp.toPx()
                items.forEachIndexed { idx, (count, color) ->
                    val y = idx * (barHeight + gap)
                    drawRoundRect(
                        color = color.copy(alpha = 0.15f),
                        topLeft = Offset(0f, y),
                        size = Size(size.width, barHeight),
                        cornerRadius = CornerRadius(6f, 6f)
                    )
                    val filledW = if (count == 0) 0f else (size.width * (count.toFloat() / maxVal.toFloat())).coerceAtLeast(16f)
                    drawRoundRect(
                        color = color,
                        topLeft = Offset(0f, y),
                        size = Size(filledW, barHeight),
                        cornerRadius = CornerRadius(6f, 6f)
                    )
                }
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Critical: $critical", style = MaterialTheme.typography.labelSmall, color = PriorityCritical)
                Text("High: $high", style = MaterialTheme.typography.labelSmall, color = PriorityHigh)
                Text("Medium: $medium", style = MaterialTheme.typography.labelSmall, color = PriorityMedium)
                Text("Low: $low", style = MaterialTheme.typography.labelSmall, color = PriorityLow)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ResponderWorkspace(
    viewModel: ResQViewModel,
    role: UserRole,
    incidentsState: UiState<List<Incident>>,
    teams: List<RescueTeam>,
    facilities: List<Facility>
) {
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val offlineQueue by viewModel.offlineQueue.collectAsStateWithLifecycle()
    val userLat by viewModel.userLat.collectAsStateWithLifecycle()
    val userLon by viewModel.userLon.collectAsStateWithLifecycle()
    var selectedIncident by remember { mutableStateOf<Incident?>(null) }

    val missions = (incidentsState as? UiState.Success)?.data.orEmpty()
    val activeMissions = missions.filter { it.parsedStatus in listOf(IncidentStatus.DISPATCHED, IncidentStatus.EN_ROUTE, IncidentStatus.RESCUE_IN_PROGRESS) }
    val completedMissions = missions.filter { it.parsedStatus == IncidentStatus.RESOLVED }
    val myTeam = teams.firstOrNull { it.leaderUid == viewModel.currentUserId } ?: teams.firstOrNull()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            NetworkSyncBanner(
                isOnline = isOnline,
                pendingQueueCount = offlineQueue.size,
                onSyncNow = { viewModel.syncOfflineQueue() }
            )
        }

        // Team Operational Telemetry Card
        if (myTeam != null) {
            item {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("My Unit: ${myTeam.teamName}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(
                            text = "Channel: ${myTeam.contactChannel} • Members: ${myTeam.memberCount} • Capabilities: ${myTeam.capabilities.joinToString()}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TeamAvailability.entries.forEach { avail ->
                                FilterChip(
                                    selected = myTeam.parsedAvailability == avail,
                                    onClick = { viewModel.updateTeamTelemetry(myTeam.id, avail, userLat, userLon) },
                                    label = { Text(avail.label) }
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                KpiMetricCard("Active Missions", activeMissions.size.toString(), Icons.AutoMirrored.Filled.DirectionsRun, EmergencyRed, Modifier.weight(1f))
                KpiMetricCard("Completed", completedMissions.size.toString(), Icons.Filled.VerifiedUser, StatusSuccess, Modifier.weight(1f))
            }
        }

        item {
            Text("Assigned Rescue Missions", style = MaterialTheme.typography.titleLarge)
        }

        if (missions.isEmpty()) {
            item {
                EmptyStateCard(
                    icon = Icons.AutoMirrored.Filled.DirectionsRun,
                    title = "No assigned missions yet",
                    subtitle = "Dispatched emergencies from Command Authority appear here automatically with navigation and status controls."
                )
            }
        } else {
            items(missions, key = { it.id }) { inc ->
                IncidentSummaryCard(
                    incident = inc,
                    onClick = { selectedIncident = inc }
                )
            }
        }
    }

    if (selectedIncident != null) {
        IncidentDetailSheet(
            incident = selectedIncident!!,
            role = role,
            teams = teams,
            facilities = facilities,
            viewModel = viewModel,
            onDismiss = { selectedIncident = null }
        )
    }
}
