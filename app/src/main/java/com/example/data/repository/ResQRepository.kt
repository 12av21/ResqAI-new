package com.example.data.repository

import android.content.Context
import com.example.R
import com.example.core.OperationType
import com.example.core.handleFirestoreError
import com.example.data.local.OfflineSosDao
import com.example.data.local.OfflineSosEntity
import com.example.data.model.AuditLog
import com.example.data.model.Facility
import com.example.data.model.FacilityStatus
import com.example.data.model.FacilityType
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.IncidentUpdate
import com.example.data.model.MissingPerson
import com.example.data.model.MissingStatus
import com.example.data.model.PriorityLevel
import com.example.data.model.RescueTeam
import com.example.data.model.SystemSettings
import com.example.data.model.TeamAvailability
import com.example.data.model.UserProfile
import com.example.data.model.UserRole
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await
import java.util.UUID

private const val BOOTSTRAPPED_ADMIN_EMAIL = "adarshverma7376@gmail.com"

class ResQRepository(
    private val db: FirebaseFirestore,
    private val offlineSosDao: OfflineSosDao,
    private val auth: FirebaseAuth = Firebase.auth
) {
    constructor(context: Context, offlineSosDao: OfflineSosDao) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        ),
        offlineSosDao
    )

    private fun requireUserId(): String {
        return auth.currentUser?.uid?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("User must be signed in with Google before accessing Firestore.")
    }

    private fun <T> Flow<T>.logFirestoreErrors(uid: String, operation: OperationType, path: String): Flow<T> =
        this.catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val exceptionToLog = firestoreError ?: (error as? Exception)
            if (exceptionToLog != null && auth.currentUser?.uid == uid) {
                handleFirestoreError(exceptionToLog, operation, path)
            }
            throw error
        }

    // --- USER PROFILE & RBAC ---

    suspend fun ensureUserProfile(): Result<UserProfile> {
        val user = auth.currentUser ?: return Result.failure(IllegalStateException("Not authenticated"))
        val path = "users/${user.uid}"
        return try {
            val docRef = db.collection("users").document(user.uid)
            val snap = docRef.get().await()
            if (snap.exists()) {
                val existing = snap.toObject(UserProfile::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                if (existing != null) return Result.success(existing)
            }
            val initialRole = if (user.email == BOOTSTRAPPED_ADMIN_EMAIL && user.isEmailVerified) {
                UserRole.ADMIN.name
            } else {
                UserRole.CITIZEN.name
            }
            val profile = UserProfile(
                id = user.uid,
                userId = user.uid,
                displayName = (user.displayName ?: user.email?.substringBefore("@") ?: "ResQAI User").take(80),
                email = (user.email ?: "user@resqai.app").take(120),
                role = initialRole,
                active = true
            )
            docRef.set(profile.toCreateMap()).await()
            Result.success(profile)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    fun observeCurrentUserProfile(uid: String): Flow<UserProfile?> = flow {
        val current = requireUserId()
        check(current == uid)
        val path = "users/$uid"
        emitAll(
            db.collection("users").document(uid)
                .snapshots()
                .map { it.toObject(UserProfile::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .logFirestoreErrors(uid, OperationType.GET, path)
        )
    }

    fun observeAllUsers(uid: String): Flow<List<UserProfile>> = flow {
        requireUserId()
        emitAll(
            db.collection("users")
                .snapshots()
                .map { snap -> snap.toObjects(UserProfile::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .logFirestoreErrors(uid, OperationType.LIST, "users")
        )
    }

    suspend fun updateUserRoleAndStatus(
        targetUid: String,
        newRole: UserRole,
        active: Boolean,
        actorProfile: UserProfile
    ): Result<Unit> {
        val path = "users/$targetUid"
        return try {
            requireUserId()
            db.collection("users").document(targetUid).update(
                mapOf(
                    "role" to newRole.name,
                    "active" to active,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            recordAuditLog(
                actorProfile = actorProfile,
                action = "UPDATE_USER_RBAC",
                targetType = "USER",
                targetId = targetUid,
                details = "Assigned role ${newRole.name}, active=$active"
            )
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- INCIDENTS ---

    fun observeMyIncidents(uid: String): Flow<List<Incident>> = flow {
        val current = requireUserId()
        check(current == uid)
        emitAll(
            db.collection("incidents")
                .whereEqualTo("reporterId", uid)
                .snapshots()
                .map { snap ->
                    snap.toObjects(Incident::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                }
                .logFirestoreErrors(uid, OperationType.LIST, "incidents(reporterId)")
        )
    }

    fun observeAssignedIncidents(uid: String): Flow<List<Incident>> = flow {
        val current = requireUserId()
        check(current == uid)
        emitAll(
            db.collection("incidents")
                .whereArrayContains("authorizedUids", uid)
                .snapshots()
                .map { snap ->
                    snap.toObjects(Incident::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.priorityScore }
                }
                .logFirestoreErrors(uid, OperationType.LIST, "incidents(authorizedUids)")
        )
    }

    fun observeAllIncidents(uid: String): Flow<List<Incident>> = flow {
        requireUserId()
        emitAll(
            db.collection("incidents")
                .snapshots()
                .map { snap ->
                    snap.toObjects(Incident::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.priorityScore }
                }
                .logFirestoreErrors(uid, OperationType.LIST, "incidents(all)")
        )
    }

    fun observeIncidentUpdates(
        uid: String,
        incidentId: String,
        allowAllForCommand: Boolean = false
    ): Flow<List<IncidentUpdate>> = flow {
        requireUserId()
        val path = "incidents/$incidentId/updates"
        val baseRef = db.collection("incidents").document(incidentId).collection("updates")
        val query = if (allowAllForCommand) baseRef else baseRef.whereArrayContains("authorizedUids", uid)
        emitAll(
            query
                .snapshots()
                .map { snap ->
                    snap.toObjects(IncidentUpdate::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                }
                .logFirestoreErrors(uid, OperationType.LIST, path)
        )
    }

    suspend fun submitIncidentOnline(incident: Incident, actorRole: UserRole): Result<String> {
        val docId = "inc_${incident.idempotencyKey.replace(Regex("[^a-zA-Z0-9_\\-]"), "").take(110)}"
        val path = "incidents/$docId"
        return try {
            val uid = requireUserId()
            val cleanIncident = incident.copy(
                reporterId = uid,
                authorizedUids = (incident.authorizedUids + uid).distinct().take(10)
            )
            db.collection("incidents").document(docId).set(cleanIncident.toCreateMap()).await()

            val update = IncidentUpdate(
                incidentId = docId,
                reporterId = uid,
                authorizedUids = cleanIncident.authorizedUids,
                authorId = uid,
                authorName = cleanIncident.reporterName,
                authorRole = actorRole.name,
                message = "SOS report received (${cleanIncident.priorityLevel}, score ${cleanIncident.priorityScore}/100 via ${cleanIncident.aiSource}).",
                statusSnapshot = IncidentStatus.SUBMITTED.name
            )
            db.collection("incidents").document(docId).collection("updates")
                .document("upd_${UUID.randomUUID().toString().take(12)}")
                .set(update.toCreateMap())
                .await()

            Result.success(docId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    // --- OFFLINE ROOM QUEUE ---

    fun observeOfflineQueue(uid: String): Flow<List<OfflineSosEntity>> =
        offlineSosDao.observePendingForUser(uid)

    suspend fun enqueueOfflineSos(entity: OfflineSosEntity) {
        offlineSosDao.upsert(entity)
    }

    suspend fun getOfflineQueueOnce(uid: String): List<OfflineSosEntity> =
        offlineSosDao.getAllForUserOnce(uid)

    suspend fun markOfflineSyncing(key: String, retryCount: Int) {
        offlineSosDao.updateSyncState(key, "SYNCING", retryCount, null)
    }

    suspend fun markOfflineSyncFailed(key: String, retryCount: Int, error: String) {
        offlineSosDao.updateSyncState(key, "SYNC_FAILED", retryCount, error.take(240))
    }

    suspend fun removeOfflineQueueItem(key: String) {
        offlineSosDao.deleteByKey(key)
    }

    // --- AUTHORITY & RESPONDER OPERATIONS ---

    suspend fun verifyAndDispatchIncident(
        incident: Incident,
        newStatus: IncidentStatus,
        overridePriority: PriorityLevel?,
        overrideScore: Long?,
        overrideReason: String?,
        team: RescueTeam?,
        hospitalId: String?,
        shelterId: String?,
        mergeDuplicateIntoId: String?,
        actorProfile: UserProfile
    ): Result<Unit> {
        val path = "incidents/${incident.id}"
        return try {
            val uid = requireUserId()
            require(incident.id.isNotBlank())
            val newAuthUids = buildList {
                addAll(incident.authorizedUids)
                if (incident.reporterId.isNotBlank()) add(incident.reporterId)
                if (team != null && team.leaderUid.isNotBlank()) add(team.leaderUid)
            }.distinct().take(10)

            val updates = mutableMapOf<String, Any>(
                "status" to newStatus.name,
                "verifiedByAuthority" to true,
                "authorizedUids" to newAuthUids,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (overridePriority != null) updates["priorityLevel"] = overridePriority.name
            if (overrideScore != null) updates["priorityScore"] = overrideScore.coerceIn(0L, 100L)
            if (!overrideReason.isNullOrBlank()) updates["overrideReason"] = overrideReason.take(500)
            if (team != null) {
                updates["assignedTeamId"] = team.id
                updates["assignedTeamName"] = team.teamName.take(100)
                updates["assignedResponderId"] = team.leaderUid
            }
            if (!hospitalId.isNullOrBlank()) updates["recommendedHospitalId"] = hospitalId
            if (!shelterId.isNullOrBlank()) updates["recommendedShelterId"] = shelterId
            if (!mergeDuplicateIntoId.isNullOrBlank()) updates["possibleDuplicateOfId"] = mergeDuplicateIntoId

            db.collection("incidents").document(incident.id).update(updates).await()

            if (team != null) {
                db.collection("rescue_teams").document(team.id).update(
                    mapOf(
                        "availabilityStatus" to TeamAvailability.DEPLOYED.name,
                        "currentIncidentId" to incident.id,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }

            val logMsg = buildString {
                append("Status set to ${newStatus.label}")
                if (team != null) append(" • Dispatched ${team.teamName}")
                if (!overrideReason.isNullOrBlank()) append(" • Override: $overrideReason")
            }
            db.collection("incidents").document(incident.id).collection("updates")
                .document("upd_${UUID.randomUUID().toString().take(12)}")
                .set(
                    IncidentUpdate(
                        incidentId = incident.id,
                        reporterId = incident.reporterId,
                        authorizedUids = newAuthUids,
                        authorId = uid,
                        authorName = actorProfile.displayName,
                        authorRole = actorProfile.role,
                        message = logMsg.take(500),
                        statusSnapshot = newStatus.name
                    ).toCreateMap()
                ).await()

            recordAuditLog(actorProfile, "INCIDENT_${newStatus.name}", "INCIDENT", incident.id, logMsg)
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateResponderMissionStatus(
        incident: Incident,
        newStatus: IncidentStatus,
        rescueReport: String,
        actorProfile: UserProfile
    ): Result<Unit> {
        val path = "incidents/${incident.id}"
        return try {
            val uid = requireUserId()
            require(incident.id.isNotBlank())
            val updates = mutableMapOf<String, Any>(
                "status" to newStatus.name,
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (rescueReport.isNotBlank()) {
                updates["rescueReport"] = rescueReport.take(1000)
            }
            db.collection("incidents").document(incident.id).update(updates).await()

            if (newStatus == IncidentStatus.RESOLVED && !incident.assignedTeamId.isNullOrBlank()) {
                try {
                    db.collection("rescue_teams").document(incident.assignedTeamId).update(
                        mapOf(
                            "availabilityStatus" to TeamAvailability.AVAILABLE.name,
                            "currentIncidentId" to FieldValue.delete(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    ).await()
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    // Do not fail mission resolution if team doc ownership changed
                }
            }

            val updateAuthorizedUids = (incident.authorizedUids + listOfNotNull(
                incident.reporterId.takeIf { it.isNotBlank() },
                uid
            )).distinct().take(10)

            db.collection("incidents").document(incident.id).collection("updates")
                .document("upd_${UUID.randomUUID().toString().take(12)}")
                .set(
                    IncidentUpdate(
                        incidentId = incident.id,
                        reporterId = incident.reporterId,
                        authorizedUids = updateAuthorizedUids,
                        authorId = uid,
                        authorName = actorProfile.displayName,
                        authorRole = actorProfile.role,
                        message = "Responder update (${newStatus.label}): ${rescueReport.ifBlank { "Mission status updated" }}".take(500),
                        statusSnapshot = newStatus.name
                    ).toCreateMap()
                ).await()

            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- RESCUE TEAMS ---

    fun observeRescueTeams(uid: String): Flow<List<RescueTeam>> = flow {
        requireUserId()
        emitAll(
            db.collection("rescue_teams")
                .whereEqualTo("publicVisible", true)
                .snapshots()
                .map { snap -> snap.toObjects(RescueTeam::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .logFirestoreErrors(uid, OperationType.LIST, "rescue_teams")
        )
    }

    suspend fun saveRescueTeam(team: RescueTeam, actorProfile: UserProfile): Result<Unit> {
        val docId = team.id.ifBlank { "team_${UUID.randomUUID().toString().take(10)}" }
        val path = "rescue_teams/$docId"
        return try {
            requireUserId()
            if (team.id.isBlank()) {
                db.collection("rescue_teams").document(docId).set(team.toCreateMap()).await()
            } else {
                db.collection("rescue_teams").document(docId).update(
                    mapOf(
                        "teamName" to team.teamName.take(80),
                        "availabilityStatus" to TeamAvailability.fromRaw(team.availabilityStatus).name,
                        "memberCount" to team.memberCount.coerceIn(1L, 200L),
                        "capabilities" to team.capabilities.take(10),
                        "latitude" to team.latitude,
                        "longitude" to team.longitude,
                        "contactChannel" to team.contactChannel.take(80),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            recordAuditLog(actorProfile, "UPSERT_RESCUE_TEAM", "RESCUE_TEAM", docId, "Saved team ${team.teamName}")
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun updateTeamTelemetry(
        teamId: String,
        availability: TeamAvailability,
        lat: Double,
        lon: Double
    ): Result<Unit> {
        val path = "rescue_teams/$teamId"
        return try {
            requireUserId()
            db.collection("rescue_teams").document(teamId).update(
                mapOf(
                    "availabilityStatus" to availability.name,
                    "latitude" to lat.coerceIn(-90.0, 90.0),
                    "longitude" to lon.coerceIn(-180.0, 180.0),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- FACILITIES ---

    fun observeFacilities(uid: String): Flow<List<Facility>> = flow {
        requireUserId()
        emitAll(
            db.collection("facilities")
                .whereEqualTo("publicVisible", true)
                .snapshots()
                .map { snap -> snap.toObjects(Facility::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .logFirestoreErrors(uid, OperationType.LIST, "facilities")
        )
    }

    suspend fun saveFacility(facility: Facility, actorProfile: UserProfile): Result<Unit> {
        val docId = facility.id.ifBlank { "fac_${UUID.randomUUID().toString().take(10)}" }
        val path = "facilities/$docId"
        return try {
            requireUserId()
            if (facility.id.isBlank()) {
                db.collection("facilities").document(docId).set(facility.toCreateMap()).await()
            } else {
                db.collection("facilities").document(docId).update(
                    mapOf(
                        "name" to facility.name.take(120),
                        "facilityType" to FacilityType.fromRaw(facility.facilityType).name,
                        "address" to facility.address.take(250),
                        "latitude" to facility.latitude,
                        "longitude" to facility.longitude,
                        "contactNumber" to facility.contactNumber.take(40),
                        "totalCapacity" to facility.totalCapacity.coerceIn(1L, 100_000L),
                        "availableUnits" to facility.availableUnits.coerceIn(0L, 100_000L),
                        "operationalStatus" to FacilityStatus.fromRaw(facility.operationalStatus).name,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            recordAuditLog(actorProfile, "UPSERT_FACILITY", "FACILITY", docId, "Saved ${facility.facilityType} ${facility.name}")
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    // --- MISSING PERSONS ---

    fun observeMissingPersons(uid: String): Flow<List<MissingPerson>> = flow {
        requireUserId()
        emitAll(
            db.collection("missing_persons")
                .whereEqualTo("publicVisible", true)
                .snapshots()
                .map { snap ->
                    snap.toObjects(MissingPerson::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                }
                .logFirestoreErrors(uid, OperationType.LIST, "missing_persons")
        )
    }

    suspend fun createMissingPerson(person: MissingPerson): Result<String> {
        val docId = "mp_${UUID.randomUUID().toString().take(12)}"
        val path = "missing_persons/$docId"
        return try {
            val uid = requireUserId()
            val payload = person.copy(reporterId = uid, status = MissingStatus.MISSING.name).toCreateMap()
            db.collection("missing_persons").document(docId).set(payload).await()
            Result.success(docId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun recordMissingPersonAiCandidate(
        personId: String,
        similarityScore: Double,
        candidateSummary: String
    ): Result<Unit> {
        val path = "missing_persons/$personId"
        return try {
            requireUserId()
            db.collection("missing_persons").document(personId).update(
                mapOf(
                    "status" to MissingStatus.CANDIDATE_FOUND.name,
                    "aiSimilarityScore" to similarityScore.coerceIn(0.0, 1.0),
                    "aiCandidateSummary" to candidateSummary.take(1000),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun verifyMissingPersonMatch(
        personId: String,
        confirmFound: Boolean,
        verificationNote: String,
        actorProfile: UserProfile
    ): Result<Unit> {
        val path = "missing_persons/$personId"
        return try {
            val uid = requireUserId()
            val status = if (confirmFound) MissingStatus.VERIFIED_FOUND.name else MissingStatus.MISSING.name
            db.collection("missing_persons").document(personId).update(
                mapOf(
                    "status" to status,
                    "verificationNote" to verificationNote.take(500),
                    "verifiedByUid" to uid,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            recordAuditLog(actorProfile, "VERIFY_MISSING_PERSON", "MISSING_PERSON", personId, "Set $status: $verificationNote")
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    // --- ADMIN SETTINGS & AUDIT LOGS ---

    fun observeSystemSettings(uid: String): Flow<SystemSettings> = flow {
        requireUserId()
        emitAll(
            db.collection("system_settings").document("global")
                .snapshots()
                .map { snap ->
                    snap.toObject(SystemSettings::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        ?: SystemSettings()
                }
                .logFirestoreErrors(uid, OperationType.GET, "system_settings/global")
        )
    }

    suspend fun updateSystemSettings(settings: SystemSettings, actorProfile: UserProfile): Result<Unit> {
        val path = "system_settings/global"
        return try {
            val uid = requireUserId()
            db.collection("system_settings").document("global").set(settings.toWriteMap(uid)).await()
            recordAuditLog(actorProfile, "UPDATE_SYSTEM_SETTINGS", "SYSTEM_SETTINGS", "global", "Updated AI thresholds and controls")
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    fun observeAuditLogs(uid: String): Flow<List<AuditLog>> = flow {
        requireUserId()
        emitAll(
            db.collection("audit_logs")
                .snapshots()
                .map { snap ->
                    snap.toObjects(AuditLog::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                        .sortedByDescending { it.createdAt?.toDate()?.time ?: 0L }
                }
                .logFirestoreErrors(uid, OperationType.LIST, "audit_logs")
        )
    }

    suspend fun recordAuditLog(
        actorProfile: UserProfile,
        action: String,
        targetType: String,
        targetId: String,
        details: String
    ) {
        val uid = auth.currentUser?.uid ?: return
        val logId = "log_${UUID.randomUUID().toString().take(12)}"
        try {
            db.collection("audit_logs").document(logId).set(
                AuditLog(
                    actorId = uid,
                    actorEmail = actorProfile.email,
                    actorRole = actorProfile.role,
                    action = action,
                    targetType = targetType,
                    targetId = targetId,
                    details = details
                ).toCreateMap()
            ).await()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, "audit_logs/$logId")
        }
    }

    // --- REGIONAL INFRASTRUCTURE INITIALIZATION (Authorized Authority/Admin Action) ---

    suspend fun initializeRegionalInfrastructure(
        centerLat: Double,
        centerLon: Double,
        actorProfile: UserProfile
    ): Result<Unit> {
        return try {
            val uid = requireUserId()
            val sampleFacilities = listOf(
                Facility(
                    id = "fac_metro_trauma",
                    name = "Metro Trauma & Emergency Center",
                    facilityType = FacilityType.HOSPITAL.name,
                    address = "120 Civic Medical Plaza",
                    latitude = centerLat + 0.014,
                    longitude = centerLon - 0.011,
                    contactNumber = "+1-800-555-0140",
                    totalCapacity = 240,
                    availableUnits = 42,
                    emergencyCapabilities = listOf("TRAUMA", "BURN_UNIT", "ICU", "TRIAGE"),
                    operationalStatus = FacilityStatus.OPEN.name
                ),
                Facility(
                    id = "fac_st_jude_relief",
                    name = "St. Jude Regional Hospital",
                    facilityType = FacilityType.HOSPITAL.name,
                    address = "880 Harbor View Blvd",
                    latitude = centerLat - 0.018,
                    longitude = centerLon + 0.015,
                    contactNumber = "+1-800-555-0188",
                    totalCapacity = 160,
                    availableUnits = 19,
                    emergencyCapabilities = listOf("SURGERY", "PEDIATRIC_ER", "WATERBORNE_CARE"),
                    operationalStatus = FacilityStatus.LIMITED.name
                ),
                Facility(
                    id = "fac_civic_shelter",
                    name = "Northgate Resilience Shelter",
                    facilityType = FacilityType.SHELTER.name,
                    address = "450 Northgate Convention Hall",
                    latitude = centerLat + 0.008,
                    longitude = centerLon + 0.019,
                    contactNumber = "+1-800-555-0122",
                    totalCapacity = 600,
                    availableUnits = 315,
                    emergencyCapabilities = listOf("FOOD_WATER", "POWER_BACKUP", "MEDICAL_POST"),
                    operationalStatus = FacilityStatus.OPEN.name
                )
            )
            sampleFacilities.forEach { fac ->
                val facRef = db.collection("facilities").document(fac.id)
                if (!facRef.get().await().exists()) {
                    facRef.set(fac.toCreateMap()).await()
                }
            }

            val sampleTeams = listOf(
                RescueTeam(
                    id = "team_swiftwater_alpha",
                    teamName = "SwiftWater Alpha Unit",
                    leaderUid = uid,
                    capabilities = listOf("FLOOD", "CYCLONE", "WATER_RESCUE"),
                    memberCount = 8,
                    availabilityStatus = TeamAvailability.AVAILABLE.name,
                    latitude = centerLat + 0.006,
                    longitude = centerLon - 0.008,
                    contactChannel = "VHF-CH-04"
                ),
                RescueTeam(
                    id = "team_usar_bravo",
                    teamName = "USAR Structural Bravo",
                    leaderUid = uid,
                    capabilities = listOf("EARTHQUAKE", "BUILDING_COLLAPSE", "LANDSLIDE", "FIRE"),
                    memberCount = 12,
                    availabilityStatus = TeamAvailability.AVAILABLE.name,
                    latitude = centerLat - 0.010,
                    longitude = centerLon - 0.005,
                    contactChannel = "TAC-NET-02"
                ),
                RescueTeam(
                    id = "team_hazmat_med",
                    teamName = "Rapid Med & Hazmat Charlie",
                    leaderUid = uid,
                    capabilities = listOf("INDUSTRIAL", "FIRE", "MEDICAL", "ALL"),
                    memberCount = 6,
                    availabilityStatus = TeamAvailability.AVAILABLE.name,
                    latitude = centerLat + 0.012,
                    longitude = centerLon + 0.010,
                    contactChannel = "MED-OPS-09"
                )
            )
            sampleTeams.forEach { team ->
                val teamRef = db.collection("rescue_teams").document(team.id)
                if (!teamRef.get().await().exists()) {
                    teamRef.set(team.toCreateMap()).await()
                }
            }

            recordAuditLog(actorProfile, "INIT_INFRASTRUCTURE", "SYSTEM", "regional", "Initialized regional hospitals, shelters, and rescue units")
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "facilities/rescue_teams")
            Result.failure(e)
        }
    }
}
