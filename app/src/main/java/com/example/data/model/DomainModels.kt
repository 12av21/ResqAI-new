package com.example.data.model

import androidx.annotation.Keep
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.IgnoreExtraProperties

enum class UserRole(val label: String) {
    CITIZEN("Citizen"),
    RESPONDER("Responder"),
    AUTHORITY("Authority"),
    ADMIN("Admin");

    companion object {
        fun fromRaw(raw: String?): UserRole =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: CITIZEN
    }
}

enum class DisasterCategory(val label: String) {
    FLOOD("Flood"),
    EARTHQUAKE("Earthquake"),
    LANDSLIDE("Landslide"),
    CYCLONE("Cyclone"),
    FIRE("Fire Accident"),
    BUILDING_COLLAPSE("Building Collapse"),
    INDUSTRIAL("Industrial Accident"),
    OTHER("Other Emergency");

    companion object {
        fun fromRaw(raw: String?): DisasterCategory =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: OTHER
    }
}

enum class PriorityLevel(val label: String) {
    CRITICAL("Critical"),
    HIGH("High"),
    MEDIUM("Medium"),
    LOW("Low");

    companion object {
        fun fromRaw(raw: String?): PriorityLevel =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: MEDIUM
    }
}

enum class IncidentStatus(val label: String) {
    SUBMITTED("Submitted"),
    VERIFIED("Verified"),
    DISPATCHED("Dispatched"),
    EN_ROUTE("En Route"),
    RESCUE_IN_PROGRESS("Rescue In Progress"),
    RESOLVED("Resolved"),
    MERGED_DUPLICATE("Merged Duplicate"),
    REJECTED("Rejected");

    companion object {
        fun fromRaw(raw: String?): IncidentStatus =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: SUBMITTED
    }
}

enum class TeamAvailability(val label: String) {
    AVAILABLE("Available"),
    DEPLOYED("Deployed"),
    OFF_DUTY("Off Duty");

    companion object {
        fun fromRaw(raw: String?): TeamAvailability =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: AVAILABLE
    }
}

enum class FacilityType(val label: String) {
    HOSPITAL("Hospital"),
    SHELTER("Shelter");

    companion object {
        fun fromRaw(raw: String?): FacilityType =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: SHELTER
    }
}

enum class FacilityStatus(val label: String) {
    OPEN("Open"),
    LIMITED("Limited"),
    FULL("Full"),
    CLOSED("Closed");

    companion object {
        fun fromRaw(raw: String?): FacilityStatus =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: OPEN
    }
}

enum class MissingStatus(val label: String) {
    MISSING("Missing"),
    CANDIDATE_FOUND("Candidate Match"),
    VERIFIED_FOUND("Verified Found");

    companion object {
        fun fromRaw(raw: String?): MissingStatus =
            entries.firstOrNull { it.name.equals(raw, ignoreCase = true) } ?: MISSING
    }
}

@Keep
@IgnoreExtraProperties
data class UserProfile(
    @DocumentId val id: String = "",
    val userId: String = "",
    val displayName: String = "",
    val email: String = "",
    val phone: String? = null,
    val role: String = UserRole.CITIZEN.name,
    val active: Boolean = true,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val parsedRole: UserRole get() = UserRole.fromRaw(role)

    fun toCreateMap(): Map<String, Any> = mapOf(
        "userId" to userId,
        "displayName" to displayName.take(80),
        "email" to email.take(120),
        "phone" to phone?.take(30)?.takeIf { it.isNotBlank() },
        "role" to UserRole.fromRaw(role).name,
        "active" to active,
        "createdAt" to FieldValue.serverTimestamp(),
        "updatedAt" to FieldValue.serverTimestamp()
    ).filterValues { it != null }.mapValues { it.value!! }
}

@Keep
@IgnoreExtraProperties
data class Incident(
    @DocumentId val id: String = "",
    val reporterId: String = "",
    val reporterName: String = "",
    val contactInfo: String = "",
    val title: String = "",
    val category: String = DisasterCategory.OTHER.name,
    val description: String = "",
    val severityInfo: String = "",
    val affectedPeople: Long = 1L,
    val locality: String = "",
    val address: String = "",
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val evidenceBase64: String? = null,
    val evidenceLabel: String? = null,
    val priorityLevel: String = PriorityLevel.MEDIUM.name,
    val priorityScore: Long = 50L,
    val aiSummary: String = "",
    val aiUrgencyIndicators: List<String> = emptyList(),
    val aiConfidence: Double = 0.7,
    val aiRecommendedHospitalId: String? = null,
    val aiRecommendedShelterId: String? = null,
    val aiRecommendedTeamId: String? = null,
    val aiRecommendationReason: String = "",
    val aiSource: String = "FALLBACK_RULES",
    val possibleDuplicateOfId: String? = null,
    val duplicateSimilarityNote: String? = null,
    val status: String = IncidentStatus.SUBMITTED.name,
    val verifiedByAuthority: Boolean = false,
    val overrideReason: String? = null,
    val assignedTeamId: String? = null,
    val assignedTeamName: String? = null,
    val assignedResponderId: String? = null,
    val recommendedHospitalId: String? = null,
    val recommendedShelterId: String? = null,
    val authorizedUids: List<String> = emptyList(),
    val idempotencyKey: String = "",
    val rescueReport: String? = null,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val parsedCategory: DisasterCategory get() = DisasterCategory.fromRaw(category)
    val parsedPriority: PriorityLevel get() = PriorityLevel.fromRaw(priorityLevel)
    val parsedStatus: IncidentStatus get() = IncidentStatus.fromRaw(status)

    fun toCreateMap(): Map<String, Any> = mapOf(
        "reporterId" to reporterId,
        "reporterName" to reporterName.take(80).ifBlank { "Citizen" },
        "contactInfo" to contactInfo.take(120).ifBlank { "Not provided" },
        "title" to title.take(140),
        "category" to DisasterCategory.fromRaw(category).name,
        "description" to description.take(2000),
        "severityInfo" to severityInfo.take(200).ifBlank { "Standard" },
        "affectedPeople" to affectedPeople.coerceIn(0L, 1_000_000L),
        "locality" to locality.take(120),
        "address" to address.take(250),
        "latitude" to latitude.coerceIn(-90.0, 90.0),
        "longitude" to longitude.coerceIn(-180.0, 180.0),
        "evidenceBase64" to evidenceBase64?.takeIf { it.isNotBlank() && it.length <= 300_000 },
        "evidenceLabel" to evidenceLabel?.take(140)?.takeIf { it.isNotBlank() },
        "priorityLevel" to PriorityLevel.fromRaw(priorityLevel).name,
        "priorityScore" to priorityScore.coerceIn(0L, 100L),
        "aiSummary" to aiSummary.take(1000),
        "aiUrgencyIndicators" to aiUrgencyIndicators.take(10).map { it.take(100) },
        "aiConfidence" to aiConfidence.coerceIn(0.0, 1.0),
        "aiRecommendedHospitalId" to aiRecommendedHospitalId?.takeIf { it.isNotBlank() },
        "aiRecommendedShelterId" to aiRecommendedShelterId?.takeIf { it.isNotBlank() },
        "aiRecommendedTeamId" to aiRecommendedTeamId?.takeIf { it.isNotBlank() },
        "aiRecommendationReason" to aiRecommendationReason.take(1000),
        "aiSource" to if (aiSource == "GEMINI") "GEMINI" else "FALLBACK_RULES",
        "possibleDuplicateOfId" to possibleDuplicateOfId?.takeIf { it.isNotBlank() },
        "duplicateSimilarityNote" to duplicateSimilarityNote?.take(500)?.takeIf { it.isNotBlank() },
        "status" to IncidentStatus.SUBMITTED.name,
        "verifiedByAuthority" to false,
        "recommendedHospitalId" to (recommendedHospitalId ?: aiRecommendedHospitalId)?.takeIf { it.isNotBlank() },
        "recommendedShelterId" to (recommendedShelterId ?: aiRecommendedShelterId)?.takeIf { it.isNotBlank() },
        "authorizedUids" to authorizedUids.ifEmpty { listOf(reporterId) }.take(10),
        "idempotencyKey" to idempotencyKey.take(128),
        "createdAt" to FieldValue.serverTimestamp(),
        "updatedAt" to FieldValue.serverTimestamp()
    ).filterValues { it != null }.mapValues { it.value!! }
}

@Keep
@IgnoreExtraProperties
data class IncidentUpdate(
    @DocumentId val id: String = "",
    val incidentId: String = "",
    val reporterId: String = "",
    val authorizedUids: List<String> = emptyList(),
    val authorId: String = "",
    val authorName: String = "",
    val authorRole: String = UserRole.CITIZEN.name,
    val message: String = "",
    val statusSnapshot: String = IncidentStatus.SUBMITTED.name,
    val createdAt: Timestamp? = null
) {
    fun toCreateMap(): Map<String, Any> = mapOf(
        "incidentId" to incidentId,
        "reporterId" to reporterId,
        "authorizedUids" to authorizedUids.ifEmpty { listOf(reporterId) }.take(10),
        "authorId" to authorId,
        "authorName" to authorName.take(80).ifBlank { "Operator" },
        "authorRole" to UserRole.fromRaw(authorRole).name,
        "message" to message.take(500),
        "statusSnapshot" to statusSnapshot.take(40),
        "createdAt" to FieldValue.serverTimestamp()
    )
}

@Keep
@IgnoreExtraProperties
data class RescueTeam(
    @DocumentId val id: String = "",
    val teamName: String = "",
    val leaderUid: String = "",
    val capabilities: List<String> = emptyList(),
    val memberCount: Long = 1L,
    val availabilityStatus: String = TeamAvailability.AVAILABLE.name,
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val currentIncidentId: String? = null,
    val contactChannel: String = "",
    val publicVisible: Boolean = true,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val parsedAvailability: TeamAvailability get() = TeamAvailability.fromRaw(availabilityStatus)

    fun toCreateMap(): Map<String, Any> = mapOf(
        "teamName" to teamName.take(80),
        "leaderUid" to leaderUid.take(128),
        "capabilities" to capabilities.take(10).map { it.take(60) },
        "memberCount" to memberCount.coerceIn(1L, 200L),
        "availabilityStatus" to TeamAvailability.fromRaw(availabilityStatus).name,
        "latitude" to latitude.coerceIn(-90.0, 90.0),
        "longitude" to longitude.coerceIn(-180.0, 180.0),
        "currentIncidentId" to currentIncidentId?.takeIf { it.isNotBlank() },
        "contactChannel" to contactChannel.take(80),
        "publicVisible" to publicVisible,
        "createdAt" to FieldValue.serverTimestamp(),
        "updatedAt" to FieldValue.serverTimestamp()
    ).filterValues { it != null }.mapValues { it.value!! }
}

@Keep
@IgnoreExtraProperties
data class Facility(
    @DocumentId val id: String = "",
    val name: String = "",
    val facilityType: String = FacilityType.HOSPITAL.name,
    val address: String = "",
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val contactNumber: String = "",
    val totalCapacity: Long = 100L,
    val availableUnits: Long = 20L,
    val emergencyCapabilities: List<String> = emptyList(),
    val operationalStatus: String = FacilityStatus.OPEN.name,
    val publicVisible: Boolean = true,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val parsedType: FacilityType get() = FacilityType.fromRaw(facilityType)
    val parsedStatus: FacilityStatus get() = FacilityStatus.fromRaw(operationalStatus)

    fun toCreateMap(): Map<String, Any> = mapOf(
        "name" to name.take(120),
        "facilityType" to FacilityType.fromRaw(facilityType).name,
        "address" to address.take(250),
        "latitude" to latitude.coerceIn(-90.0, 90.0),
        "longitude" to longitude.coerceIn(-180.0, 180.0),
        "contactNumber" to contactNumber.take(40),
        "totalCapacity" to totalCapacity.coerceIn(1L, 100_000L),
        "availableUnits" to availableUnits.coerceIn(0L, 100_000L),
        "emergencyCapabilities" to emergencyCapabilities.take(10).map { it.take(60) },
        "operationalStatus" to FacilityStatus.fromRaw(operationalStatus).name,
        "publicVisible" to publicVisible,
        "createdAt" to FieldValue.serverTimestamp(),
        "updatedAt" to FieldValue.serverTimestamp()
    )
}

@Keep
@IgnoreExtraProperties
data class MissingPerson(
    @DocumentId val id: String = "",
    val reporterId: String = "",
    val fullName: String = "",
    val age: Long = 0L,
    val gender: String = "",
    val physicalDescription: String = "",
    val lastKnownLocation: String = "",
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val photoBase64: String? = null,
    val status: String = MissingStatus.MISSING.name,
    val aiCandidateSummary: String? = null,
    val aiSimilarityScore: Double? = null,
    val verificationNote: String? = null,
    val verifiedByUid: String? = null,
    val publicVisible: Boolean = true,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null
) {
    val parsedStatus: MissingStatus get() = MissingStatus.fromRaw(status)

    fun toCreateMap(): Map<String, Any> = mapOf(
        "reporterId" to reporterId,
        "fullName" to fullName.take(100),
        "age" to age.coerceIn(0L, 130L),
        "gender" to gender.take(30),
        "physicalDescription" to physicalDescription.take(1000),
        "lastKnownLocation" to lastKnownLocation.take(200),
        "latitude" to latitude.coerceIn(-90.0, 90.0),
        "longitude" to longitude.coerceIn(-180.0, 180.0),
        "photoBase64" to photoBase64?.takeIf { it.isNotBlank() && it.length <= 300_000 },
        "status" to MissingStatus.MISSING.name,
        "publicVisible" to publicVisible,
        "createdAt" to FieldValue.serverTimestamp(),
        "updatedAt" to FieldValue.serverTimestamp()
    ).filterValues { it != null }.mapValues { it.value!! }
}

@Keep
@IgnoreExtraProperties
data class AuditLog(
    @DocumentId val id: String = "",
    val actorId: String = "",
    val actorEmail: String = "",
    val actorRole: String = UserRole.CITIZEN.name,
    val action: String = "",
    val targetType: String = "",
    val targetId: String = "",
    val details: String = "",
    val createdAt: Timestamp? = null
) {
    fun toCreateMap(): Map<String, Any> = mapOf(
        "actorId" to actorId,
        "actorEmail" to actorEmail.take(120).ifBlank { "unknown@resqai.app" },
        "actorRole" to UserRole.fromRaw(actorRole).name,
        "action" to action.take(120),
        "targetType" to targetType.take(60),
        "targetId" to targetId.take(128),
        "details" to details.take(500),
        "createdAt" to FieldValue.serverTimestamp()
    )
}

@Keep
@IgnoreExtraProperties
data class SystemSettings(
    @DocumentId val id: String = "global",
    val criticalThreshold: Long = 80L,
    val highThreshold: Long = 55L,
    val mediumThreshold: Long = 30L,
    val autoDuplicateCheck: Boolean = true,
    val geminiTriageEnabled: Boolean = true,
    val maintenanceMode: Boolean = false,
    val updatedBy: String = "",
    val updatedAt: Timestamp? = null
) {
    fun toWriteMap(actorUid: String): Map<String, Any> = mapOf(
        "criticalThreshold" to criticalThreshold.coerceIn(50L, 95L),
        "highThreshold" to highThreshold.coerceIn(30L, 75L),
        "mediumThreshold" to mediumThreshold.coerceIn(10L, 50L),
        "autoDuplicateCheck" to autoDuplicateCheck,
        "geminiTriageEnabled" to geminiTriageEnabled,
        "maintenanceMode" to maintenanceMode,
        "updatedBy" to actorUid,
        "updatedAt" to FieldValue.serverTimestamp()
    )
}
