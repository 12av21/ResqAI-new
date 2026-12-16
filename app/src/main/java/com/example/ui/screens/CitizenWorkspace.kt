package com.example.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddAPhoto
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.CrisisAlert
import androidx.compose.material.icons.filled.GpsFixed
import androidx.compose.material.icons.filled.HealthAndSafety
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.PendingActions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.core.ImageUtils
import com.example.data.local.OfflineSosEntity
import com.example.data.model.DisasterCategory
import com.example.data.model.Facility
import com.example.data.model.Incident
import com.example.data.model.RescueTeam
import com.example.data.model.UserProfile
import com.example.data.model.UserRole
import com.example.ui.components.EmptyStateCard
import com.example.ui.components.IncidentDetailSheet
import com.example.ui.components.NetworkSyncBanner
import com.example.ui.components.PriorityBadge
import com.example.ui.components.StatusPill
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyDeep
import com.example.ui.theme.NavyPrimary
import com.example.ui.viewmodel.ResQViewModel
import com.example.ui.viewmodel.UiState
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CitizenWorkspace(
    viewModel: ResQViewModel,
    profile: UserProfile?,
    role: UserRole,
    incidentsState: UiState<List<Incident>>,
    teams: List<RescueTeam>,
    facilities: List<Facility>
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val offlineQueue by viewModel.offlineQueue.collectAsStateWithLifecycle()
    val isBusy by viewModel.isBusy.collectAsStateWithLifecycle()
    val lastSosResult by viewModel.lastSosResult.collectAsStateWithLifecycle()
    val guidanceText by viewModel.guidanceText.collectAsStateWithLifecycle()
    val guidanceLoading by viewModel.guidanceLoading.collectAsStateWithLifecycle()
    val userLat by viewModel.userLat.collectAsStateWithLifecycle()
    val userLon by viewModel.userLon.collectAsStateWithLifecycle()

    var title by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf(DisasterCategory.FLOOD) }
    var description by remember { mutableStateOf("") }
    var severityInfo by remember { mutableStateOf("") }
    var affectedPeopleText by remember { mutableStateOf("1") }
    var locality by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var contactInfo by remember { mutableStateOf(profile?.phone ?: profile?.email ?: "") }
    var latText by remember(userLat) { mutableStateOf(String.format(Locale.US, "%.5f", userLat)) }
    var lonText by remember(userLon) { mutableStateOf(String.format(Locale.US, "%.5f", userLon)) }
    var evidenceBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var evidenceBase64 by remember { mutableStateOf<String?>(null) }
    var evidenceLabel by remember { mutableStateOf<String?>(null) }
    var validationError by remember { mutableStateOf<String?>(null) }
    var gpsStatusNote by remember { mutableStateOf("Tap Detect GPS or enter coordinates manually") }
    var selectedIncident by remember { mutableStateOf<Incident?>(null) }
    var showGuideDialog by remember { mutableStateOf(false) }

    @SuppressLint("MissingPermission")
    fun fetchCurrentGps() {
        val fused = LocationServices.getFusedLocationProviderClient(context)
        gpsStatusNote = "Acquiring GPS fix..."
        fused.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
            .addOnSuccessListener { loc ->
                if (loc != null) {
                    viewModel.updateUserLocation(loc.latitude, loc.longitude, fromGps = true)
                    latText = String.format(Locale.US, "%.5f", loc.latitude)
                    lonText = String.format(Locale.US, "%.5f", loc.longitude)
                    gpsStatusNote = "GPS fix locked (±${loc.accuracy.toInt()}m)"
                } else {
                    fused.lastLocation.addOnSuccessListener { last ->
                        if (last != null) {
                            viewModel.updateUserLocation(last.latitude, last.longitude, fromGps = true)
                            latText = String.format(Locale.US, "%.5f", last.latitude)
                            lonText = String.format(Locale.US, "%.5f", last.longitude)
                            gpsStatusNote = "Last known GPS location loaded"
                        } else {
                            gpsStatusNote = "GPS unavailable in simulator; manual coordinates active"
                        }
                    }
                }
            }
            .addOnFailureListener {
                gpsStatusNote = "Unable to lock GPS; enter coordinates manually"
            }
    }

    val locationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
            fetchCurrentGps()
        } else {
            gpsStatusNote = "Location permission denied; manual coordinates enabled"
        }
    }

    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val decoded = ImageUtils.decodeAndCompressUri(context, uri)
                if (decoded != null) {
                    evidenceBitmap = decoded.first
                    evidenceBase64 = decoded.second
                    evidenceLabel = "Citizen photo evidence"
                }
            }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            NetworkSyncBanner(
                isOnline = isOnline,
                pendingQueueCount = offlineQueue.size,
                onSyncNow = { viewModel.syncOfflineQueue() }
            )
        }

        // Hero SOS Header Banner
        item {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = NavyDeep),
                modifier = Modifier.fillMaxWidth()
            ) {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Image(
                        painter = painterResource(id = R.drawable.img_command_hero),
                        contentDescription = "Emergency Operations Command Map",
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(140.dp),
                        contentScale = ContentScale.Crop,
                        alpha = 0.35f
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Filled.CrisisAlert, contentDescription = null, tint = EmergencyRed)
                            Text(
                                text = "CITIZEN EMERGENCY SOS",
                                style = MaterialTheme.typography.labelSmall,
                                color = Color.White,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        Text(
                            text = "Report an Emergency Immediately",
                            style = MaterialTheme.typography.headlineSmall,
                            color = Color.White,
                            fontWeight = FontWeight.Bold
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedButton(
                                onClick = {
                                    viewModel.requestEmergencyGuidance(selectedCategory, locality)
                                    showGuideDialog = true
                                },
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                                modifier = Modifier.testTag("emergency_guidance_button")
                            ) {
                                Icon(Icons.Filled.HealthAndSafety, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("AI Safety Guide")
                            }
                        }
                    }
                }
            }
        }

        // SOS Form Card
        item {
            Card(
                shape = MaterialTheme.shapes.large,
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text("Incident Details", style = MaterialTheme.typography.titleLarge)

                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it; validationError = null },
                        label = { Text("Incident Title *") },
                        placeholder = { Text("e.g., Flash flood trapping family on roof") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sos_title_input")
                    )

                    Text("Disaster Category *", style = MaterialTheme.typography.labelMedium)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        DisasterCategory.entries.forEach { cat ->
                            FilterChip(
                                selected = selectedCategory == cat,
                                onClick = { selectedCategory = cat },
                                label = { Text(cat.label) }
                            )
                        }
                    }

                    OutlinedTextField(
                        value = description,
                        onValueChange = { description = it; validationError = null },
                        label = { Text("Description & Immediate Hazards *") },
                        placeholder = { Text("Describe trapped people, injuries, water level, fire spread...") },
                        minLines = 3,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sos_description_input")
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedTextField(
                            value = severityInfo,
                            onValueChange = { severityInfo = it },
                            label = { Text("Severity Info *") },
                            placeholder = { Text("e.g., 2 injured, power out") },
                            modifier = Modifier
                                .weight(1.4f)
                                .testTag("sos_severity_input")
                        )
                        OutlinedTextField(
                            value = affectedPeopleText,
                            onValueChange = { affectedPeopleText = it.filter { c -> c.isDigit() } },
                            label = { Text("Affected *") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true,
                            modifier = Modifier
                                .weight(0.8f)
                                .testTag("sos_affected_input")
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        OutlinedTextField(
                            value = locality,
                            onValueChange = { locality = it; validationError = null },
                            label = { Text("Locality / Area *") },
                            singleLine = true,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("sos_locality_input")
                        )
                        OutlinedTextField(
                            value = contactInfo,
                            onValueChange = { contactInfo = it },
                            label = { Text("Contact Phone/Email *") },
                            singleLine = true,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("sos_contact_input")
                        )
                    }

                    OutlinedTextField(
                        value = address,
                        onValueChange = { address = it; validationError = null },
                        label = { Text("Street Address / Landmark *") },
                        singleLine = true,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("sos_address_input")
                    )

                    // GPS Coordinates + Auto Detect
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = latText,
                            onValueChange = { latText = it },
                            label = { Text("Latitude") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = lonText,
                            onValueChange = { lonText = it },
                            label = { Text("Longitude") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            singleLine = true,
                            modifier = Modifier.weight(1f)
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = gpsStatusNote,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedButton(
                            onClick = {
                                val fineGranted = ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.ACCESS_FINE_LOCATION
                                ) == PackageManager.PERMISSION_GRANTED
                                if (fineGranted) {
                                    fetchCurrentGps()
                                } else {
                                    locationPermissionLauncher.launch(
                                        arrayOf(
                                            Manifest.permission.ACCESS_FINE_LOCATION,
                                            Manifest.permission.ACCESS_COARSE_LOCATION
                                        )
                                    )
                                }
                            },
                            modifier = Modifier.testTag("detect_gps_button")
                        ) {
                            Icon(Icons.Filled.GpsFixed, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Detect GPS")
                        }
                    }

                    // Evidence Photo Picker (zero-permission Android Photo Picker)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedButton(
                            onClick = {
                                photoPickerLauncher.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                                )
                            },
                            modifier = Modifier.testTag("upload_evidence_button")
                        ) {
                            Icon(Icons.Filled.AddAPhoto, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(if (evidenceBitmap == null) "Attach Photo Evidence" else "Change Photo")
                        }
                        if (evidenceBitmap != null) {
                            Image(
                                bitmap = evidenceBitmap!!.asImageBitmap(),
                                contentDescription = "Selected evidence",
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(RoundedCornerShape(8.dp)),
                                contentScale = ContentScale.Crop
                            )
                        }
                    }

                    if (!validationError.isNullOrBlank()) {
                        Surface(
                            color = MaterialTheme.colorScheme.errorContainer,
                            shape = MaterialTheme.shapes.small,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = validationError!!,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }

                    fun validateAndSubmit(forceOffline: Boolean) {
                        val lat = latText.toDoubleOrNull()
                        val lon = lonText.toDoubleOrNull()
                        val affected = affectedPeopleText.toLongOrNull() ?: -1L
                        when {
                            title.trim().length < 3 -> validationError = "Enter an incident title (at least 3 characters)."
                            description.trim().length < 5 -> validationError = "Describe the emergency (at least 5 characters)."
                            locality.trim().length < 2 -> validationError = "Enter the locality or neighborhood."
                            address.trim().length < 2 -> validationError = "Enter a street address or landmark."
                            contactInfo.trim().length < 3 -> validationError = "Provide contact phone or email."
                            affected < 0 -> validationError = "Affected people must be 0 or greater."
                            lat == null || lat !in -90.0..90.0 -> validationError = "Latitude must be between -90 and 90."
                            lon == null || lon !in -180.0..180.0 -> validationError = "Longitude must be between -180 and 180."
                            else -> {
                                validationError = null
                                viewModel.submitSosReport(
                                    title = title.trim(),
                                    category = selectedCategory,
                                    description = description.trim(),
                                    severityInfo = severityInfo.trim().ifBlank { "Urgent assistance requested" },
                                    affectedPeople = affected,
                                    locality = locality.trim(),
                                    address = address.trim(),
                                    contactInfo = contactInfo.trim(),
                                    latitude = lat,
                                    longitude = lon,
                                    evidenceBitmap = evidenceBitmap,
                                    evidenceBase64 = evidenceBase64,
                                    evidenceLabel = evidenceLabel,
                                    forceQueueOffline = forceOffline
                                )
                                title = ""
                                description = ""
                                severityInfo = ""
                                evidenceBitmap = null
                                evidenceBase64 = null
                                evidenceLabel = null
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Button(
                            onClick = { validateAndSubmit(forceOffline = false) },
                            enabled = !isBusy,
                            colors = ButtonDefaults.buttonColors(containerColor = EmergencyRed, contentColor = Color.White),
                            modifier = Modifier
                                .weight(1.4f)
                                .height(50.dp)
                                .testTag("submit_sos_button")
                        ) {
                            if (isBusy) {
                                CircularProgressIndicator(modifier = Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                            } else {
                                Icon(Icons.AutoMirrored.Filled.Send, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text(if (isOnline) "Send SOS Now" else "Queue SOS Offline", fontWeight = FontWeight.Bold)
                            }
                        }

                        if (isOnline) {
                            OutlinedButton(
                                onClick = { validateAndSubmit(forceOffline = true) },
                                enabled = !isBusy,
                                modifier = Modifier
                                    .weight(0.9f)
                                    .height(50.dp)
                                    .testTag("queue_offline_sos_button")
                            ) {
                                Icon(Icons.Filled.CloudOff, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Save Local")
                            }
                        }
                    }
                }
            }
        }

        // Local Offline Queue (explicitly separated from server-confirmed reports)
        if (offlineQueue.isNotEmpty()) {
            item {
                Text(
                    text = "Local Offline Queue (${offlineQueue.size})",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.error
                )
            }
            items(offlineQueue, key = { it.idempotencyKey }) { queued ->
                OfflineQueueCard(queued)
            }
        }

        // Server-Confirmed Reported Incidents
        item {
            Text(
                text = "My Server-Confirmed SOS Reports",
                style = MaterialTheme.typography.titleLarge
            )
        }

        when (incidentsState) {
            is UiState.Loading -> item {
                Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            is UiState.Error -> item {
                EmptyStateCard(
                    icon = Icons.Filled.CrisisAlert,
                    title = "Unable to load SOS reports",
                    subtitle = incidentsState.message
                )
            }
            is UiState.Success -> {
                if (incidentsState.data.isEmpty()) {
                    item {
                        EmptyStateCard(
                            icon = Icons.Filled.PendingActions,
                            title = "No SOS reports submitted yet",
                            subtitle = "Use the emergency form above to transmit an SOS report or queue one offline."
                        )
                    }
                } else {
                    items(incidentsState.data, key = { it.id }) { inc ->
                        IncidentSummaryCard(
                            incident = inc,
                            onClick = { selectedIncident = inc }
                        )
                    }
                }
            }
        }
    }

    if (lastSosResult != null) {
        val result = lastSosResult!!
        AlertDialog(
            onDismissRequest = { viewModel.dismissLastSosResult() },
            icon = {
                Icon(
                    imageVector = if (result.deliveredToServer) Icons.Filled.CheckCircle else Icons.Filled.CloudOff,
                    contentDescription = null,
                    tint = if (result.deliveredToServer) NavyPrimary else EmergencyRed
                )
            },
            title = {
                Text(
                    text = if (result.deliveredToServer) "SOS Confirmed by Server" else "Saved to Offline Queue",
                    fontWeight = FontWeight.Bold
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Tracking ID: ${result.incidentId}", style = MaterialTheme.typography.labelSmall)
                    if (result.deliveredToServer) {
                        PriorityBadge(result.priorityLevel, result.priorityScore)
                        Text("AI Source: ${result.aiSource}", style = MaterialTheme.typography.labelMedium)
                    }
                    Text(result.summary, style = MaterialTheme.typography.bodyMedium)
                    if (!result.duplicateNote.isNullOrBlank()) {
                        Text(
                            text = "Duplicate Alert: ${result.duplicateNote}",
                            style = MaterialTheme.typography.bodySmall,
                            color = EmergencyRed
                        )
                    }
                }
            },
            confirmButton = {
                Button(onClick = { viewModel.dismissLastSosResult() }) { Text("Done") }
            }
        )
    }

    if (showGuideDialog) {
        AlertDialog(
            onDismissRequest = { showGuideDialog = false },
            title = { Text("${selectedCategory.label} Safety Guide") },
            text = {
                if (guidanceLoading && guidanceText.isBlank()) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp))
                        Text("Generating Gemini emergency instructions...")
                    }
                } else {
                    Text(guidanceText, style = MaterialTheme.typography.bodyMedium)
                }
            },
            confirmButton = {
                TextButton(onClick = { showGuideDialog = false }) { Text("Close") }
            }
        )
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
private fun OfflineQueueCard(item: OfflineSosEntity) {
    val timeStr = remember(item.createdAtMillis) {
        SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date(item.createdAtMillis))
    }
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.45f))
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(item.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Surface(color = EmergencyRed, shape = RoundedCornerShape(6.dp)) {
                    Text(
                        text = item.syncStatus,
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
            }
            Text("${item.locality} • Queued at $timeStr • Retries: ${item.retryCount}", style = MaterialTheme.typography.bodySmall)
            if (!item.lastError.isNullOrBlank()) {
                Text("Last error: ${item.lastError}", style = MaterialTheme.typography.bodySmall, color = EmergencyRed)
            }
        }
    }
}

@Composable
fun IncidentSummaryCard(
    incident: Incident,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .testTag("incident_card_${incident.id}"),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                PriorityBadge(incident.parsedPriority, incident.priorityScore)
                StatusPill(incident.parsedStatus)
            }
            Text(text = incident.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                text = incident.aiSummary.ifBlank { incident.description },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "${incident.parsedCategory.label} • ${incident.locality}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = incident.assignedTeamName?.let { "Team: $it" } ?: "${incident.affectedPeople} affected",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}
