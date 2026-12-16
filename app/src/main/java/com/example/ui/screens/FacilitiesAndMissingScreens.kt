package com.example.ui.screens

import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddAPhoto
import androidx.compose.material.icons.filled.FaceRetouchingNatural
import androidx.compose.material.icons.filled.HomeWork
import androidx.compose.material.icons.filled.LocalHospital
import androidx.compose.material.icons.filled.PersonSearch
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.GeoUtils
import com.example.core.ImageUtils
import com.example.data.model.Facility
import com.example.data.model.FacilityStatus
import com.example.data.model.FacilityType
import com.example.data.model.MissingPerson
import com.example.data.model.MissingStatus
import com.example.data.model.UserRole
import com.example.ui.components.EmptyStateCard
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.StatusSuccess
import com.example.ui.theme.StatusWarning
import com.example.ui.viewmodel.ResQViewModel
import kotlinx.coroutines.launch

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FacilitiesScreen(
    viewModel: ResQViewModel,
    role: UserRole,
    facilities: List<Facility>
) {
    val userLat by viewModel.userLat.collectAsStateWithLifecycle()
    val userLon by viewModel.userLon.collectAsStateWithLifecycle()
    var typeFilter by remember { mutableStateOf<FacilityType?>(null) }
    var search by remember { mutableStateOf("") }
    var showCreateDialog by remember { mutableStateOf(false) }

    val filtered = remember(facilities, typeFilter, search, userLat, userLon) {
        facilities
            .filter { fac ->
                (typeFilter == null || fac.parsedType == typeFilter) &&
                    (search.isBlank() || fac.name.contains(search, ignoreCase = true) || fac.address.contains(search, ignoreCase = true))
            }
            .sortedBy { GeoUtils.haversineKm(userLat, userLon, it.latitude, it.longitude) }
    }

    Scaffold(
        floatingActionButton = {
            if (role == UserRole.AUTHORITY || role == UserRole.ADMIN) {
                FloatingActionButton(
                    onClick = { showCreateDialog = true },
                    containerColor = NavyPrimary,
                    contentColor = Color.White,
                    modifier = Modifier.testTag("add_facility_fab")
                ) {
                    Icon(Icons.Filled.Add, contentDescription = "Add facility")
                }
            }
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    label = { Text("Search hospitals & emergency shelters") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            item {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = typeFilter == null, onClick = { typeFilter = null }, label = { Text("All (${facilities.size})") })
                    FilterChip(selected = typeFilter == FacilityType.HOSPITAL, onClick = { typeFilter = FacilityType.HOSPITAL }, label = { Text("Hospitals") })
                    FilterChip(selected = typeFilter == FacilityType.SHELTER, onClick = { typeFilter = FacilityType.SHELTER }, label = { Text("Shelters") })
                }
            }

            if (filtered.isEmpty()) {
                item {
                    EmptyStateCard(
                        icon = Icons.Filled.LocalHospital,
                        title = "No facilities registered",
                        subtitle = "Authorities and Admins can add hospitals and emergency shelters or initialize regional resources."
                    )
                }
            } else {
                items(filtered, key = { it.id }) { fac ->
                    val dist = GeoUtils.haversineKm(userLat, userLon, fac.latitude, fac.longitude)
                    FacilityCard(fac = fac, distanceText = GeoUtils.formatDistance(dist))
                }
            }
        }
    }

    if (showCreateDialog) {
        CreateFacilityDialog(
            defaultLat = userLat,
            defaultLon = userLon,
            onDismiss = { showCreateDialog = false },
            onSave = { fac ->
                viewModel.saveFacility(fac)
                showCreateDialog = false
            }
        )
    }
}

@Composable
private fun FacilityCard(fac: Facility, distanceText: String) {
    val isHospital = fac.parsedType == FacilityType.HOSPITAL
    val statusColor = when (fac.parsedStatus) {
        FacilityStatus.OPEN -> StatusSuccess
        FacilityStatus.LIMITED -> StatusWarning
        FacilityStatus.FULL, FacilityStatus.CLOSED -> EmergencyRed
    }
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(
                        imageVector = if (isHospital) Icons.Filled.LocalHospital else Icons.Filled.HomeWork,
                        contentDescription = null,
                        tint = if (isHospital) EmergencyRed else NavyPrimary,
                        modifier = Modifier.size(20.dp)
                    )
                    Text(fac.parsedType.label.uppercase(), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                }
                Surface(color = statusColor.copy(alpha = 0.14f), shape = RoundedCornerShape(8.dp)) {
                    Text(
                        text = "${fac.parsedStatus.label} • $distanceText",
                        style = MaterialTheme.typography.labelSmall,
                        color = statusColor,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }
            Text(fac.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text("${fac.address} • ${fac.contactNumber}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                text = if (isHospital) "Available Beds: ${fac.availableUnits} / ${fac.totalCapacity}" else "Available Shelter Spaces: ${fac.availableUnits} / ${fac.totalCapacity}",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreateFacilityDialog(
    defaultLat: Double,
    defaultLon: Double,
    onDismiss: () -> Unit,
    onSave: (Facility) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var type by remember { mutableStateOf(FacilityType.HOSPITAL) }
    var address by remember { mutableStateOf("") }
    var contact by remember { mutableStateOf("+1-800-555-0199") }
    var totalCap by remember { mutableStateOf("200") }
    var availCap by remember { mutableStateOf("45") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Register Facility") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FacilityType.entries.forEach { ft ->
                        FilterChip(selected = type == ft, onClick = { type = ft }, label = { Text(ft.label) })
                    }
                }
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Facility Name *") })
                OutlinedTextField(value = address, onValueChange = { address = it }, label = { Text("Address *") })
                OutlinedTextField(value = contact, onValueChange = { contact = it }, label = { Text("Contact Number *") })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = totalCap,
                        onValueChange = { totalCap = it.filter(Char::isDigit) },
                        label = { Text("Capacity") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(
                        value = availCap,
                        onValueChange = { availCap = it.filter(Char::isDigit) },
                        label = { Text("Available") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (name.trim().length >= 2 && address.trim().length >= 2) {
                        onSave(
                            Facility(
                                name = name.trim(),
                                facilityType = type.name,
                                address = address.trim(),
                                latitude = defaultLat,
                                longitude = defaultLon,
                                contactNumber = contact.trim(),
                                totalCapacity = (totalCap.toLongOrNull() ?: 100L).coerceAtLeast(1L),
                                availableUnits = availCap.toLongOrNull() ?: 10L,
                                emergencyCapabilities = listOf("EMERGENCY_TRIAGE"),
                                operationalStatus = FacilityStatus.OPEN.name
                            )
                        )
                    }
                }
            ) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
fun MissingPersonsScreen(
    viewModel: ResQViewModel,
    role: UserRole,
    missingPersons: List<MissingPerson>
) {
    val userLat by viewModel.userLat.collectAsStateWithLifecycle()
    val userLon by viewModel.userLon.collectAsStateWithLifecycle()
    var search by remember { mutableStateOf("") }
    var showReportDialog by remember { mutableStateOf(false) }
    var candidateTarget by remember { mutableStateOf<MissingPerson?>(null) }
    var verifyTarget by remember { mutableStateOf<MissingPerson?>(null) }

    val filtered = remember(missingPersons, search) {
        missingPersons.filter { mp ->
            search.isBlank() ||
                mp.fullName.contains(search, ignoreCase = true) ||
                mp.lastKnownLocation.contains(search, ignoreCase = true) ||
                mp.physicalDescription.contains(search, ignoreCase = true)
        }
    }

    Scaffold(
        floatingActionButton = {
            FloatingActionButton(
                onClick = { showReportDialog = true },
                containerColor = EmergencyRed,
                contentColor = Color.White,
                modifier = Modifier.testTag("report_missing_person_fab")
            ) {
                Icon(Icons.Filled.Add, contentDescription = "Report missing person")
            }
        }
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "AI similarity scores assist screening only. Human authority verification is strictly required before confirming any identity match.",
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
            item {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    label = { Text("Search missing person records") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            if (filtered.isEmpty()) {
                item {
                    EmptyStateCard(
                        icon = Icons.Filled.PersonSearch,
                        title = "No missing person records",
                        subtitle = "Report a missing person with photo & last-known location to enable Gemini Vision candidate matching."
                    )
                }
            } else {
                items(filtered, key = { it.id }) { person ->
                    MissingPersonCard(
                        person = person,
                        canVerify = role == UserRole.AUTHORITY || role == UserRole.ADMIN,
                        onRunCandidateMatch = { candidateTarget = person },
                        onVerifyClick = { verifyTarget = person }
                    )
                }
            }
        }
    }

    if (showReportDialog) {
        ReportMissingPersonDialog(
            defaultLat = userLat,
            defaultLon = userLon,
            onDismiss = { showReportDialog = false },
            onSubmit = { mp ->
                viewModel.reportMissingPerson(mp)
                showReportDialog = false
            }
        )
    }

    if (candidateTarget != null) {
        CandidateMatchDialog(
            person = candidateTarget!!,
            viewModel = viewModel,
            onDismiss = { candidateTarget = null }
        )
    }

    if (verifyTarget != null) {
        VerifyMatchDialog(
            person = verifyTarget!!,
            onDismiss = { verifyTarget = null },
            onConfirm = { confirm, note ->
                viewModel.verifyMissingPersonMatch(verifyTarget!!.id, confirm, note)
                verifyTarget = null
            }
        )
    }
}

@Composable
private fun MissingPersonCard(
    person: MissingPerson,
    canVerify: Boolean,
    onRunCandidateMatch: () -> Unit,
    onVerifyClick: () -> Unit
) {
    val badgeColor = when (person.parsedStatus) {
        MissingStatus.MISSING -> EmergencyRed
        MissingStatus.CANDIDATE_FOUND -> StatusWarning
        MissingStatus.VERIFIED_FOUND -> StatusSuccess
    }
    val bmp = remember(person.photoBase64) { ImageUtils.decodeBase64ToBitmap(person.photoBase64) }

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (bmp != null) {
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = person.fullName,
                        modifier = Modifier
                            .size(72.dp)
                            .clip(RoundedCornerShape(12.dp)),
                        contentScale = ContentScale.Crop
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Surface(color = badgeColor.copy(alpha = 0.14f), shape = RoundedCornerShape(6.dp)) {
                        Text(
                            text = person.parsedStatus.label.uppercase(),
                            style = MaterialTheme.typography.labelSmall,
                            color = badgeColor,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                        )
                    }
                    Text("${person.fullName} (${person.age}, ${person.gender})", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text("Last seen: ${person.lastKnownLocation}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            Text(person.physicalDescription, style = MaterialTheme.typography.bodyMedium)

            if (person.aiSimilarityScore != null) {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                    shape = MaterialTheme.shapes.small,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text(
                            text = "AI Similarity Score: ${(person.aiSimilarityScore * 100).toInt()}% (Requires Human Verification)",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold
                        )
                        if (!person.aiCandidateSummary.isNullOrBlank()) {
                            Text(person.aiCandidateSummary, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }

            if (!person.verificationNote.isNullOrBlank()) {
                Text(
                    text = "Authority Verification: ${person.verificationNote}",
                    style = MaterialTheme.typography.bodySmall,
                    color = StatusSuccess,
                    fontWeight = FontWeight.SemiBold
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (person.parsedStatus != MissingStatus.VERIFIED_FOUND) {
                    OutlinedButton(onClick = onRunCandidateMatch, modifier = Modifier.testTag("ai_face_match_button_${person.id}")) {
                        Icon(Icons.Filled.FaceRetouchingNatural, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("AI Candidate Match")
                    }
                }
                if (canVerify && person.parsedStatus != MissingStatus.VERIFIED_FOUND) {
                    Button(
                        onClick = onVerifyClick,
                        colors = ButtonDefaults.buttonColors(containerColor = NavyPrimary),
                        modifier = Modifier.testTag("verify_missing_button_${person.id}")
                    ) {
                        Icon(Icons.Filled.Verified, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Verify Match")
                    }
                }
            }
        }
    }
}

@Composable
private fun ReportMissingPersonDialog(
    defaultLat: Double,
    defaultLon: Double,
    onDismiss: () -> Unit,
    onSubmit: (MissingPerson) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var fullName by remember { mutableStateOf("") }
    var ageText by remember { mutableStateOf("") }
    var gender by remember { mutableStateOf("Female") }
    var physicalDesc by remember { mutableStateOf("") }
    var lastLoc by remember { mutableStateOf("") }
    var photoBase64 by remember { mutableStateOf<String?>(null) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                photoBase64 = ImageUtils.decodeAndCompressUri(context, uri)?.second
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Report Missing Person") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Full Name *") })
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = ageText,
                        onValueChange = { ageText = it.filter(Char::isDigit) },
                        label = { Text("Age *") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f)
                    )
                    OutlinedTextField(value = gender, onValueChange = { gender = it }, label = { Text("Gender") }, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = lastLoc, onValueChange = { lastLoc = it }, label = { Text("Last Known Location *") })
                OutlinedTextField(
                    value = physicalDesc,
                    onValueChange = { physicalDesc = it },
                    label = { Text("Physical & Clothing Description *") },
                    minLines = 2
                )
                OutlinedButton(
                    onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                ) {
                    Icon(Icons.Filled.AddAPhoto, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (photoBase64 == null) "Upload Reference Photo" else "Photo Attached ✓")
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (fullName.trim().length >= 2 && physicalDesc.trim().length >= 5 && lastLoc.trim().length >= 2) {
                        onSubmit(
                            MissingPerson(
                                fullName = fullName.trim(),
                                age = (ageText.toLongOrNull() ?: 0L).coerceIn(0L, 130L),
                                gender = gender.trim().ifBlank { "Unspecified" },
                                physicalDescription = physicalDesc.trim(),
                                lastKnownLocation = lastLoc.trim(),
                                latitude = defaultLat,
                                longitude = defaultLon,
                                photoBase64 = photoBase64
                            )
                        )
                    }
                }
            ) { Text("Submit Report") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun CandidateMatchDialog(
    person: MissingPerson,
    viewModel: ResQViewModel,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var notes by remember { mutableStateOf("") }
    var candidateBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var resultText by remember { mutableStateOf<String?>(null) }
    val isBusy by viewModel.isBusy.collectAsStateWithLifecycle()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                candidateBitmap = ImageUtils.decodeAndCompressUri(context, uri)?.first
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("AI Vision Candidate Comparison") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Compare sighting against ${person.fullName}", style = MaterialTheme.typography.bodyMedium)
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("Sighting Appearance & Location Notes") },
                    minLines = 2
                )
                OutlinedButton(
                    onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                ) {
                    Icon(Icons.Filled.AddAPhoto, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (candidateBitmap == null) "Select Candidate Photo" else "Candidate Photo Ready ✓")
                }
                if (resultText != null) {
                    Text(resultText!!, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                }
            }
        },
        confirmButton = {
            Button(
                enabled = !isBusy,
                onClick = {
                    val refBmp = ImageUtils.decodeBase64ToBitmap(person.photoBase64)
                    viewModel.evaluateMissingPersonCandidate(
                        person = person,
                        referenceBitmap = refBmp,
                        candidateBitmap = candidateBitmap,
                        candidateNotes = notes
                    ) { res ->
                        resultText = "Similarity: ${(res.similarityScore * 100).toInt()}%\n${res.candidateSummary}"
                    }
                }
            ) { Text(if (isBusy) "Analyzing..." else "Run AI Comparison") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}

@Composable
private fun VerifyMatchDialog(
    person: MissingPerson,
    onDismiss: () -> Unit,
    onConfirm: (Boolean, String) -> Unit
) {
    var note by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Human Authority Verification") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Confirm identity verification for ${person.fullName}.", style = MaterialTheme.typography.bodyMedium)
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Verification Note / Shelter Location *") },
                    minLines = 2
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onConfirm(true, note.ifBlank { "Verified by Authority" }) },
                colors = ButtonDefaults.buttonColors(containerColor = StatusSuccess)
            ) { Text("Confirm Found") }
        },
        dismissButton = {
            Row {
                TextButton(onClick = { onConfirm(false, note.ifBlank { "Candidate rejected by Authority" }) }) {
                    Text("Reject Match", color = EmergencyRed)
                }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        }
    )
}
