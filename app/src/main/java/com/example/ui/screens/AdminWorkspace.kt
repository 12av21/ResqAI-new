package com.example.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CrisisAlert
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.ManageAccounts
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.model.AuditLog
import com.example.data.model.Incident
import com.example.data.model.RescueTeam
import com.example.data.model.SystemSettings
import com.example.data.model.TeamAvailability
import com.example.data.model.UserProfile
import com.example.data.model.UserRole
import com.example.ui.components.EmptyStateCard
import com.example.ui.components.KpiMetricCard
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.StatusSuccess
import com.example.ui.viewmodel.ResQViewModel
import com.example.ui.viewmodel.UiState
import java.text.SimpleDateFormat
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AdminWorkspace(
    viewModel: ResQViewModel,
    incidents: List<Incident>,
    teams: List<RescueTeam>
) {
    val usersState by viewModel.allUsersState.collectAsStateWithLifecycle()
    val logsState by viewModel.auditLogsState.collectAsStateWithLifecycle()
    val settingsState by viewModel.systemSettingsState.collectAsStateWithLifecycle()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()

    val users = (usersState as? UiState.Success)?.data.orEmpty()
    val logs = (logsState as? UiState.Success)?.data.orEmpty()
    val currentSettings = (settingsState as? UiState.Success)?.data ?: SystemSettings()

    var section by remember { mutableStateOf("USERS") }
    var userSearch by remember { mutableStateOf("") }

    var critSlider by remember(currentSettings) { mutableStateOf(currentSettings.criticalThreshold.toFloat()) }
    var highSlider by remember(currentSettings) { mutableStateOf(currentSettings.highThreshold.toFloat()) }
    var geminiEnabled by remember(currentSettings) { mutableStateOf(currentSettings.geminiTriageEnabled) }
    var dupEnabled by remember(currentSettings) { mutableStateOf(currentSettings.autoDuplicateCheck) }

    val filteredUsers = remember(users, userSearch) {
        users.filter { u ->
            userSearch.isBlank() ||
                u.displayName.contains(userSearch, ignoreCase = true) ||
                u.email.contains(userSearch, ignoreCase = true) ||
                u.role.contains(userSearch, ignoreCase = true)
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // KPI Summary
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    KpiMetricCard("Total Users", users.size.toString(), Icons.Filled.ManageAccounts, NavyPrimary, Modifier.weight(1f))
                    KpiMetricCard("Total Incidents", incidents.size.toString(), Icons.Filled.CrisisAlert, EmergencyRed, Modifier.weight(1f))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    KpiMetricCard(
                        "Available Teams",
                        teams.count { it.parsedAvailability == TeamAvailability.AVAILABLE }.toString(),
                        Icons.Filled.Groups,
                        StatusSuccess,
                        Modifier.weight(1f)
                    )
                    KpiMetricCard(
                        "System Health",
                        if (isOnline) "Healthy" else "Degraded",
                        Icons.Filled.CheckCircle,
                        if (isOnline) StatusSuccess else EmergencyRed,
                        Modifier.weight(1f)
                    )
                }
            }
        }

        // Admin Section Tabs
        item {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = section == "USERS",
                    onClick = { section = "USERS" },
                    leadingIcon = { Icon(Icons.Filled.AdminPanelSettings, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Users & RBAC") }
                )
                FilterChip(
                    selected = section == "SETTINGS",
                    onClick = { section = "SETTINGS" },
                    leadingIcon = { Icon(Icons.Filled.Settings, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("AI & System Config") }
                )
                FilterChip(
                    selected = section == "LOGS",
                    onClick = { section = "LOGS" },
                    leadingIcon = { Icon(Icons.Filled.History, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text("Audit Logs (${logs.size})") }
                )
            }
        }

        when (section) {
            "USERS" -> {
                item {
                    OutlinedTextField(
                        value = userSearch,
                        onValueChange = { userSearch = it },
                        label = { Text("Search users by name, email, role") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                if (filteredUsers.isEmpty()) {
                    item {
                        EmptyStateCard(
                            icon = Icons.Filled.ManageAccounts,
                            title = "No users found",
                            subtitle = "Authenticated Google users appear here for role assignment."
                        )
                    }
                } else {
                    items(filteredUsers, key = { it.userId }) { user ->
                        UserRbacCard(
                            user = user,
                            onAssignRole = { newRole ->
                                viewModel.updateUserRoleAndStatus(user.userId, newRole, user.active)
                            },
                            onToggleActive = { active ->
                                viewModel.updateUserRoleAndStatus(user.userId, user.parsedRole, active)
                            }
                        )
                    }
                }
            }

            "SETTINGS" -> {
                item {
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("AI Priority Thresholds & Triage Controls", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)

                            Text("Critical Priority Threshold: ${critSlider.toInt()}", style = MaterialTheme.typography.labelLarge)
                            Slider(value = critSlider, onValueChange = { critSlider = it }, valueRange = 65f..95f)

                            Text("High Priority Threshold: ${highSlider.toInt()}", style = MaterialTheme.typography.labelLarge)
                            Slider(value = highSlider, onValueChange = { highSlider = it }, valueRange = 40f..70f)

                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("Gemini AI Triage Enabled", style = MaterialTheme.typography.bodyMedium)
                                Switch(checked = geminiEnabled, onCheckedChange = { geminiEnabled = it })
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("Auto Duplicate Detection", style = MaterialTheme.typography.bodyMedium)
                                Switch(checked = dupEnabled, onCheckedChange = { dupEnabled = it })
                            }

                            Button(
                                onClick = {
                                    viewModel.updateSystemSettings(
                                        currentSettings.copy(
                                            criticalThreshold = critSlider.toLong(),
                                            highThreshold = highSlider.toLong().coerceAtMost(critSlider.toLong() - 5),
                                            autoDuplicateCheck = dupEnabled,
                                            geminiTriageEnabled = geminiEnabled
                                        )
                                    )
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .testTag("save_system_settings_button")
                            ) {
                                Text("Save Configuration")
                            }
                        }
                    }
                }
            }

            "LOGS" -> {
                if (logs.isEmpty()) {
                    item {
                        EmptyStateCard(
                            icon = Icons.Filled.History,
                            title = "No audit entries yet",
                            subtitle = "RBAC changes, dispatches, and system settings updates are recorded immutably here."
                        )
                    }
                } else {
                    items(logs, key = { it.id }) { log ->
                        AuditLogCard(log)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun UserRbacCard(
    user: UserProfile,
    onAssignRole: (UserRole) -> Unit,
    onToggleActive: (Boolean) -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(user.displayName, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text(user.email, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(if (user.active) "Active" else "Disabled", style = MaterialTheme.typography.labelSmall)
                    Spacer(Modifier.width(6.dp))
                    Switch(checked = user.active, onCheckedChange = onToggleActive)
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                UserRole.entries.forEach { roleOption ->
                    FilterChip(
                        selected = user.parsedRole == roleOption,
                        onClick = { onAssignRole(roleOption) },
                        label = { Text(roleOption.label, style = MaterialTheme.typography.labelSmall) }
                    )
                }
            }
        }
    }
}

@Composable
private fun AuditLogCard(log: AuditLog) {
    val timeStr = remember(log.createdAt) {
        log.createdAt?.toDate()?.let { SimpleDateFormat("MMM d, HH:mm:ss", Locale.getDefault()).format(it) } ?: "Now"
    }
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shape = RoundedCornerShape(12.dp),
        tonalElevation = 1.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(log.action, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = NavyPrimary)
                Text(timeStr, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text("${log.actorEmail} (${log.actorRole}) → ${log.targetType}:${log.targetId}", style = MaterialTheme.typography.bodySmall)
            Text(log.details, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
