package com.example.ui.viewmodel

import android.graphics.Bitmap
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.GeoUtils
import com.example.core.NetworkMonitor
import com.example.data.ai.AiFaceComparisonResult
import com.example.data.ai.ResQAiService
import com.example.data.local.OfflineSosEntity
import com.example.data.model.AuditLog
import com.example.data.model.DisasterCategory
import com.example.data.model.Facility
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.IncidentUpdate
import com.example.data.model.MissingPerson
import com.example.data.model.PriorityLevel
import com.example.data.model.RescueTeam
import com.example.data.model.SystemSettings
import com.example.data.model.TeamAvailability
import com.example.data.model.UserProfile
import com.example.data.model.UserRole
import com.example.data.repository.ResQRepository
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.UUID

private const val TAG = "ResQViewModel"
private const val STOP_TIMEOUT_MS = 5000L

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Success<T>(val data: T) : UiState<T>
    data class Error(val message: String) : UiState<Nothing>
}

data class SosSubmissionResult(
    val incidentId: String,
    val deliveredToServer: Boolean,
    val priorityLevel: PriorityLevel,
    val priorityScore: Long,
    val aiSource: String,
    val summary: String,
    val duplicateNote: String? = null
)

@OptIn(ExperimentalCoroutinesApi::class)
class ResQViewModel(
    private val repository: ResQRepository,
    private val aiService: ResQAiService,
    private val networkMonitor: NetworkMonitor,
    val currentUserId: String
) : ViewModel() {

    val isOnline: StateFlow<Boolean> = networkMonitor.isOnline

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    private val _isBusy = MutableStateFlow(false)
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    private val _lastSosResult = MutableStateFlow<SosSubmissionResult?>(null)
    val lastSosResult: StateFlow<SosSubmissionResult?> = _lastSosResult.asStateFlow()

    private val _guidanceText = MutableStateFlow("")
    val guidanceText: StateFlow<String> = _guidanceText.asStateFlow()

    private val _guidanceLoading = MutableStateFlow(false)
    val guidanceLoading: StateFlow<Boolean> = _guidanceLoading.asStateFlow()

    private val _selectedWorkspaceRole = MutableStateFlow<UserRole?>(null)

    private val _userLat = MutableStateFlow(37.7749)
    val userLat: StateFlow<Double> = _userLat.asStateFlow()

    private val _userLon = MutableStateFlow(-122.4194)
    val userLon: StateFlow<Double> = _userLon.asStateFlow()

    private val _hasGpsFix = MutableStateFlow(false)
    val hasGpsFix: StateFlow<Boolean> = _hasGpsFix.asStateFlow()

    private fun <T> Flow<T>.toUiState(label: String): StateFlow<UiState<T>> =
        this.map<T, UiState<T>> { UiState.Success(it) }
            .catch { error ->
                val firestoreError = generateSequence(error) { it.cause }
                    .filterIsInstance<FirebaseFirestoreException>()
                    .firstOrNull()
                if (firestoreError == null && error is CancellationException) throw error
                val rootError = firestoreError ?: error
                Log.w(TAG, "Error observing $label", rootError)
                emit(UiState.Error(rootError.message ?: "Failed to load $label"))
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS),
                initialValue = UiState.Loading
            )

    val userProfileState: StateFlow<UiState<UserProfile?>> =
        repository.observeCurrentUserProfile(currentUserId)
            .toUiState("user profile")

    val effectiveRole: StateFlow<UserRole> = combine(
        userProfileState,
        _selectedWorkspaceRole
    ) { state, selected ->
        val actual = (state as? UiState.Success)?.data?.parsedRole ?: UserRole.CITIZEN
        if (actual == UserRole.ADMIN && selected != null) selected else actual
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), UserRole.CITIZEN)

    val myIncidentsState: StateFlow<UiState<List<Incident>>> =
        repository.observeMyIncidents(currentUserId).toUiState("my incidents")

    val assignedIncidentsState: StateFlow<UiState<List<Incident>>> =
        repository.observeAssignedIncidents(currentUserId).toUiState("assigned incidents")

    val allIncidentsState: StateFlow<UiState<List<Incident>>> =
        userProfileState.flatMapLatest { profileState ->
            val role = (profileState as? UiState.Success)?.data?.parsedRole
            if (role == UserRole.AUTHORITY || role == UserRole.ADMIN) {
                repository.observeAllIncidents(currentUserId)
            } else {
                flowOf(emptyList())
            }
        }.toUiState("all incidents")

    val visibleIncidentsState: StateFlow<UiState<List<Incident>>> = combine(
        effectiveRole,
        myIncidentsState,
        assignedIncidentsState,
        allIncidentsState
    ) { role, myState, assignedState, allState ->
        when (role) {
            UserRole.AUTHORITY, UserRole.ADMIN -> allState
            UserRole.RESPONDER -> assignedState
            UserRole.CITIZEN -> myState
        }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), UiState.Loading)

    val rescueTeamsState: StateFlow<UiState<List<RescueTeam>>> =
        repository.observeRescueTeams(currentUserId).toUiState("rescue teams")

    val facilitiesState: StateFlow<UiState<List<Facility>>> =
        repository.observeFacilities(currentUserId).toUiState("facilities")

    val missingPersonsState: StateFlow<UiState<List<MissingPerson>>> =
        repository.observeMissingPersons(currentUserId).toUiState("missing persons")

    val allUsersState: StateFlow<UiState<List<UserProfile>>> =
        userProfileState.flatMapLatest { profileState ->
            val role = (profileState as? UiState.Success)?.data?.parsedRole
            if (role == UserRole.AUTHORITY || role == UserRole.ADMIN) {
                repository.observeAllUsers(currentUserId)
            } else {
                flowOf(emptyList())
            }
        }.toUiState("users")

    val auditLogsState: StateFlow<UiState<List<AuditLog>>> =
        userProfileState.flatMapLatest { profileState ->
            val role = (profileState as? UiState.Success)?.data?.parsedRole
            if (role == UserRole.ADMIN) {
                repository.observeAuditLogs(currentUserId)
            } else {
                flowOf(emptyList())
            }
        }.toUiState("audit logs")

    val systemSettingsState: StateFlow<UiState<SystemSettings>> =
        repository.observeSystemSettings(currentUserId).toUiState("system settings")

    val offlineQueue: StateFlow<List<OfflineSosEntity>> =
        repository.observeOfflineQueue(currentUserId)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), emptyList())

    init {
        viewModelScope.launch {
            repository.ensureUserProfile()
        }
        // Automatically sync queued offline SOS reports whenever connectivity is active
        viewModelScope.launch {
            combine(isOnline, offlineQueue) { online, queue -> online to queue }
                .collect { (online, queue) ->
                    val hasPending = queue.any { it.syncStatus == "PENDING_LOCAL" }
                    if (online && hasPending) {
                        syncOfflineQueue()
                    }
                }
        }
    }

    fun observeIncidentUpdates(incidentId: String): Flow<List<IncidentUpdate>> {
        val role = (userProfileState.value as? UiState.Success)?.data?.parsedRole
        val allowAllForCommand = role == UserRole.AUTHORITY || role == UserRole.ADMIN
        return repository.observeIncidentUpdates(currentUserId, incidentId, allowAllForCommand)
            .catch { error ->
                if (error is CancellationException) throw error
                emit(emptyList())
            }
    }

    fun updateUserLocation(lat: Double, lon: Double, fromGps: Boolean) {
        _userLat.value = lat
        _userLon.value = lon
        if (fromGps) _hasGpsFix.value = true
    }

    fun switchAdminPreviewRole(role: UserRole) {
        _selectedWorkspaceRole.value = role
    }

    fun clearToast() {
        _toastMessage.value = null
    }

    fun dismissLastSosResult() {
        _lastSosResult.value = null
    }

    fun submitSosReport(
        title: String,
        category: DisasterCategory,
        description: String,
        severityInfo: String,
        affectedPeople: Long,
        locality: String,
        address: String,
        contactInfo: String,
        latitude: Double,
        longitude: Double,
        evidenceBitmap: Bitmap?,
        evidenceBase64: String?,
        evidenceLabel: String?,
        forceQueueOffline: Boolean = false
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            try {
                val profile = (userProfileState.value as? UiState.Success)?.data
                val reporterName = profile?.displayName ?: "Citizen"
                val idempotencyKey = "sos_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}"

                val online = isOnline.value && !forceQueueOffline
                if (!online) {
                    repository.enqueueOfflineSos(
                        OfflineSosEntity(
                            idempotencyKey = idempotencyKey,
                            reporterId = currentUserId,
                            reporterName = reporterName,
                            contactInfo = contactInfo,
                            title = title,
                            category = category.name,
                            description = description,
                            severityInfo = severityInfo,
                            affectedPeople = affectedPeople,
                            locality = locality,
                            address = address,
                            latitude = latitude,
                            longitude = longitude,
                            evidenceBase64 = evidenceBase64,
                            evidenceLabel = evidenceLabel,
                            syncStatus = "PENDING_LOCAL"
                        )
                    )
                    _lastSosResult.value = SosSubmissionResult(
                        incidentId = "LOCAL-$idempotencyKey",
                        deliveredToServer = false,
                        priorityLevel = PriorityLevel.HIGH,
                        priorityScore = 0L,
                        aiSource = "OFFLINE_QUEUE",
                        summary = "Saved safely to local device queue. Will transmit automatically once connectivity returns."
                    )
                    _toastMessage.value = "Saved to Offline SOS Queue"
                    return@launch
                }

                val activeIncidents = (visibleIncidentsState.value as? UiState.Success)?.data.orEmpty()
                val teams = (rescueTeamsState.value as? UiState.Success)?.data.orEmpty()
                val facilities = (facilitiesState.value as? UiState.Success)?.data.orEmpty()
                val settings = (systemSettingsState.value as? UiState.Success)?.data ?: SystemSettings()

                val analysis = aiService.analyzeIncident(
                    title = title,
                    selectedCategory = category,
                    description = description,
                    severityInfo = severityInfo,
                    affectedPeople = affectedPeople,
                    locality = locality,
                    latitude = latitude,
                    longitude = longitude,
                    evidenceBitmap = evidenceBitmap,
                    activeIncidents = activeIncidents,
                    teams = teams,
                    facilities = facilities,
                    settings = settings,
                    isOnline = true
                )

                val incident = Incident(
                    reporterId = currentUserId,
                    reporterName = reporterName,
                    contactInfo = contactInfo,
                    title = title,
                    category = analysis.suggestedCategory.name,
                    description = description,
                    severityInfo = severityInfo,
                    affectedPeople = affectedPeople,
                    locality = locality,
                    address = address,
                    latitude = latitude,
                    longitude = longitude,
                    evidenceBase64 = evidenceBase64,
                    evidenceLabel = evidenceLabel,
                    priorityLevel = analysis.priorityLevel.name,
                    priorityScore = analysis.priorityScore,
                    aiSummary = analysis.summary,
                    aiUrgencyIndicators = analysis.urgencyIndicators,
                    aiConfidence = analysis.confidence,
                    aiRecommendedHospitalId = analysis.recommendedHospitalId,
                    aiRecommendedShelterId = analysis.recommendedShelterId,
                    aiRecommendedTeamId = analysis.recommendedTeamId,
                    aiRecommendationReason = analysis.recommendationReason,
                    aiSource = analysis.aiSource,
                    possibleDuplicateOfId = analysis.possibleDuplicateOfId,
                    duplicateSimilarityNote = analysis.duplicateNote,
                    status = IncidentStatus.SUBMITTED.name,
                    verifiedByAuthority = false,
                    recommendedHospitalId = analysis.recommendedHospitalId,
                    recommendedShelterId = analysis.recommendedShelterId,
                    authorizedUids = listOf(currentUserId),
                    idempotencyKey = idempotencyKey
                )

                val submitResult = repository.submitIncidentOnline(
                    incident = incident,
                    actorRole = profile?.parsedRole ?: UserRole.CITIZEN
                )
                submitResult.fold(
                    onSuccess = { docId ->
                        _lastSosResult.value = SosSubmissionResult(
                            incidentId = docId,
                            deliveredToServer = true,
                            priorityLevel = analysis.priorityLevel,
                            priorityScore = analysis.priorityScore,
                            aiSource = analysis.aiSource,
                            summary = analysis.summary,
                            duplicateNote = analysis.duplicateNote
                        )
                        _toastMessage.value = "SOS transmitted ($docId)"
                    },
                    onFailure = { err ->
                        // Fallback to offline queue if server transmit failed mid-flight
                        repository.enqueueOfflineSos(
                            OfflineSosEntity(
                                idempotencyKey = idempotencyKey,
                                reporterId = currentUserId,
                                reporterName = reporterName,
                                contactInfo = contactInfo,
                                title = title,
                                category = category.name,
                                description = description,
                                severityInfo = severityInfo,
                                affectedPeople = affectedPeople,
                                locality = locality,
                                address = address,
                                latitude = latitude,
                                longitude = longitude,
                                evidenceBase64 = evidenceBase64,
                                evidenceLabel = evidenceLabel,
                                syncStatus = "SYNC_FAILED",
                                retryCount = 1,
                                lastError = err.localizedMessage ?: "Network error"
                            )
                        )
                        _toastMessage.value = "Queued offline due to network error: ${err.localizedMessage}"
                    }
                )
            } finally {
                _isBusy.value = false
            }
        }
    }

    fun syncOfflineQueue() {
        viewModelScope.launch {
            if (!isOnline.value) {
                _toastMessage.value = "Still offline — queued reports will sync automatically when connected."
                return@launch
            }
            val pending = repository.getOfflineQueueOnce(currentUserId)
            if (pending.isEmpty()) return@launch
            val profile = (userProfileState.value as? UiState.Success)?.data
            val teams = (rescueTeamsState.value as? UiState.Success)?.data.orEmpty()
            val facilities = (facilitiesState.value as? UiState.Success)?.data.orEmpty()
            val settings = (systemSettingsState.value as? UiState.Success)?.data ?: SystemSettings()
            var syncedCount = 0

            for (item in pending) {
                repository.markOfflineSyncing(item.idempotencyKey, item.retryCount + 1)
                val cat = DisasterCategory.fromRaw(item.category)
                val analysis = aiService.analyzeIncident(
                    title = item.title,
                    selectedCategory = cat,
                    description = item.description,
                    severityInfo = item.severityInfo,
                    affectedPeople = item.affectedPeople,
                    locality = item.locality,
                    latitude = item.latitude,
                    longitude = item.longitude,
                    evidenceBitmap = null,
                    activeIncidents = emptyList(),
                    teams = teams,
                    facilities = facilities,
                    settings = settings,
                    isOnline = true
                )
                val incident = Incident(
                    reporterId = currentUserId,
                    reporterName = item.reporterName,
                    contactInfo = item.contactInfo,
                    title = item.title,
                    category = analysis.suggestedCategory.name,
                    description = item.description,
                    severityInfo = item.severityInfo,
                    affectedPeople = item.affectedPeople,
                    locality = item.locality,
                    address = item.address,
                    latitude = item.latitude,
                    longitude = item.longitude,
                    evidenceBase64 = item.evidenceBase64,
                    evidenceLabel = item.evidenceLabel,
                    priorityLevel = analysis.priorityLevel.name,
                    priorityScore = analysis.priorityScore,
                    aiSummary = analysis.summary,
                    aiUrgencyIndicators = analysis.urgencyIndicators,
                    aiConfidence = analysis.confidence,
                    aiRecommendedHospitalId = analysis.recommendedHospitalId,
                    aiRecommendedShelterId = analysis.recommendedShelterId,
                    aiRecommendedTeamId = analysis.recommendedTeamId,
                    aiRecommendationReason = analysis.recommendationReason,
                    aiSource = analysis.aiSource,
                    status = IncidentStatus.SUBMITTED.name,
                    verifiedByAuthority = false,
                    recommendedHospitalId = analysis.recommendedHospitalId,
                    recommendedShelterId = analysis.recommendedShelterId,
                    authorizedUids = listOf(currentUserId),
                    idempotencyKey = item.idempotencyKey
                )
                val res = repository.submitIncidentOnline(incident, profile?.parsedRole ?: UserRole.CITIZEN)
                if (res.isSuccess) {
                    repository.removeOfflineQueueItem(item.idempotencyKey)
                    syncedCount++
                } else {
                    repository.markOfflineSyncFailed(
                        item.idempotencyKey,
                        item.retryCount + 1,
                        res.exceptionOrNull()?.localizedMessage ?: "Sync error"
                    )
                }
            }
            if (syncedCount > 0) {
                _toastMessage.value = "Synced $syncedCount queued SOS report(s) to ResQAI command."
            }
        }
    }

    fun requestEmergencyGuidance(category: DisasterCategory, locality: String) {
        viewModelScope.launch {
            _guidanceLoading.value = true
            _guidanceText.value = ""
            aiService.streamEmergencyGuidance(category, locality, isOnline.value).collect { result ->
                result.fold(
                    onSuccess = { text ->
                        _guidanceText.value = text
                        _guidanceLoading.value = false
                    },
                    onFailure = { err ->
                        _guidanceText.value = "${aiService.offlineSafetyGuide(category)}\n\n(AI guidance fallback: ${err.localizedMessage})"
                        _guidanceLoading.value = false
                    }
                )
            }
        }
    }

    fun verifyAndDispatchIncident(
        incident: Incident,
        newStatus: IncidentStatus,
        overridePriority: PriorityLevel?,
        overrideScore: Long?,
        overrideReason: String?,
        team: RescueTeam?,
        hospitalId: String?,
        shelterId: String?,
        mergeDuplicateIntoId: String? = null
    ) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            _isBusy.value = true
            val res = repository.verifyAndDispatchIncident(
                incident = incident,
                newStatus = newStatus,
                overridePriority = overridePriority,
                overrideScore = overrideScore,
                overrideReason = overrideReason,
                team = team,
                hospitalId = hospitalId,
                shelterId = shelterId,
                mergeDuplicateIntoId = mergeDuplicateIntoId,
                actorProfile = actor
            )
            _isBusy.value = false
            _toastMessage.value = res.fold(
                onSuccess = { "Updated incident to ${newStatus.label}" },
                onFailure = { "Action failed: ${it.localizedMessage}" }
            )
        }
    }

    fun updateResponderMission(incident: Incident, status: IncidentStatus, rescueReport: String) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            _isBusy.value = true
            val res = repository.updateResponderMissionStatus(incident, status, rescueReport, actor)
            _isBusy.value = false
            _toastMessage.value = res.fold(
                onSuccess = { "Mission updated: ${status.label}" },
                onFailure = { "Update failed: ${it.localizedMessage}" }
            )
        }
    }

    fun updateTeamTelemetry(teamId: String, availability: TeamAvailability, lat: Double, lon: Double) {
        viewModelScope.launch {
            val res = repository.updateTeamTelemetry(teamId, availability, lat, lon)
            _toastMessage.value = res.fold(
                onSuccess = { "Team availability updated (${availability.label})" },
                onFailure = { "Telemetry update failed: ${it.localizedMessage}" }
            )
        }
    }

    fun saveRescueTeam(team: RescueTeam) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            val res = repository.saveRescueTeam(team, actor)
            _toastMessage.value = res.fold(
                onSuccess = { "Rescue team saved" },
                onFailure = { "Failed to save team: ${it.localizedMessage}" }
            )
        }
    }

    fun saveFacility(facility: Facility) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            val res = repository.saveFacility(facility, actor)
            _toastMessage.value = res.fold(
                onSuccess = { "Facility saved" },
                onFailure = { "Failed to save facility: ${it.localizedMessage}" }
            )
        }
    }

    fun reportMissingPerson(person: MissingPerson) {
        viewModelScope.launch {
            _isBusy.value = true
            val res = repository.createMissingPerson(person)
            _isBusy.value = false
            _toastMessage.value = res.fold(
                onSuccess = { "Missing person report published" },
                onFailure = { "Failed to submit report: ${it.localizedMessage}" }
            )
        }
    }

    fun evaluateMissingPersonCandidate(
        person: MissingPerson,
        referenceBitmap: Bitmap?,
        candidateBitmap: Bitmap?,
        candidateNotes: String,
        onComplete: (AiFaceComparisonResult) -> Unit
    ) {
        viewModelScope.launch {
            _isBusy.value = true
            val aiResult = aiService.compareMissingPersonCandidate(
                personName = person.fullName,
                physicalDescription = person.physicalDescription,
                referenceBitmap = referenceBitmap,
                candidateBitmap = candidateBitmap,
                candidateNotes = candidateNotes
            )
            repository.recordMissingPersonAiCandidate(
                personId = person.id,
                similarityScore = aiResult.similarityScore,
                candidateSummary = aiResult.candidateSummary
            )
            _isBusy.value = false
            onComplete(aiResult)
        }
    }

    fun verifyMissingPersonMatch(personId: String, confirmFound: Boolean, note: String) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            val res = repository.verifyMissingPersonMatch(personId, confirmFound, note, actor)
            _toastMessage.value = res.fold(
                onSuccess = { if (confirmFound) "Verified match confirmed" else "Returned to Missing status" },
                onFailure = { "Verification failed: ${it.localizedMessage}" }
            )
        }
    }

    fun updateUserRoleAndStatus(targetUid: String, role: UserRole, active: Boolean) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            val res = repository.updateUserRoleAndStatus(targetUid, role, active, actor)
            _toastMessage.value = res.fold(
                onSuccess = { "Updated role to ${role.label}" },
                onFailure = { "Role update failed: ${it.localizedMessage}" }
            )
        }
    }

    fun updateSystemSettings(settings: SystemSettings) {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            val res = repository.updateSystemSettings(settings, actor)
            _toastMessage.value = res.fold(
                onSuccess = { "System thresholds updated" },
                onFailure = { "Settings update failed: ${it.localizedMessage}" }
            )
        }
    }

    fun initializeRegionalInfrastructure() {
        viewModelScope.launch {
            val actor = (userProfileState.value as? UiState.Success)?.data ?: return@launch
            _isBusy.value = true
            val res = repository.initializeRegionalInfrastructure(userLat.value, userLon.value, actor)
            _isBusy.value = false
            _toastMessage.value = res.fold(
                onSuccess = { "Initialized regional hospitals, shelters, and rescue teams" },
                onFailure = { "Setup failed: ${it.localizedMessage}" }
            )
        }
    }

    fun rankTeamsForIncident(incident: Incident, teams: List<RescueTeam>) =
        GeoUtils.rankRescueTeams(incident.latitude, incident.longitude, incident.parsedCategory, teams)

    override fun onCleared() {
        super.onCleared()
        networkMonitor.release()
    }
}
