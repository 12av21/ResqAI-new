package com.example.data.ai

import android.graphics.Bitmap
import android.util.Log
import com.example.core.GeoUtils
import com.example.data.model.DisasterCategory
import com.example.data.model.Facility
import com.example.data.model.FacilityType
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.PriorityLevel
import com.example.data.model.RescueTeam
import com.example.data.model.SystemSettings
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.QuotaExceededException
import com.google.firebase.ai.type.RequestTimeoutException
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.ServerException
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.ai.type.thinkingConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

private const val TAG = "ResQAiService"
private const val PRIMARY_TIMEOUT_MS = 25_000L
private const val FALLBACK_TIMEOUT_MS = 35_000L

private val TRANSIENT_HTTP_STATUS_REGEX = Regex("\\b(?:429|503|504)\\b")
private val NON_TRANSIENT_HTTP_STATUS_REGEX = Regex("\\b(?:400|401|403)\\b")
private val TRANSIENT_SERVER_ERROR_PHRASES = listOf(
    "unavailable",
    "overloaded",
    "high demand",
    "resource exhausted",
    "resource_exhausted",
    "quota",
    "rate limit",
    "too many requests",
    "deadline exceeded",
)

data class AiIncidentAnalysis(
    val suggestedCategory: DisasterCategory,
    val priorityLevel: PriorityLevel,
    val priorityScore: Long,
    val summary: String,
    val urgencyIndicators: List<String>,
    val confidence: Double,
    val recommendedTeamId: String?,
    val recommendedHospitalId: String?,
    val recommendedShelterId: String?,
    val recommendationReason: String,
    val possibleDuplicateOfId: String?,
    val duplicateNote: String?,
    val aiSource: String, // "GEMINI" or "FALLBACK_RULES"
    val errorNotice: String? = null
)

data class AiFaceComparisonResult(
    val similarityScore: Double,
    val candidateSummary: String,
    val usedGemini: Boolean,
    val errorNotice: String? = null
)

class ResQAiService {

    private val incidentSchema = Schema.obj(
        properties = mapOf(
            "category" to Schema.enumeration(
                values = DisasterCategory.entries.map { it.name },
                description = "Disaster category classified from the report"
            ),
            "priorityScore" to Schema.integer(
                description = "Priority score from 0 to 100 considering affected people, risk to life, injuries, and time sensitivity"
            ),
            "summary" to Schema.string(
                description = "Concise 1-2 sentence operational incident summary"
            ),
            "urgencyIndicators" to Schema.array(
                items = Schema.string(),
                description = "Up to 5 short urgency indicators extracted from the incident"
            ),
            "confidence" to Schema.double(
                description = "Confidence score from 0.0 to 1.0"
            ),
            "recommendationReason" to Schema.string(
                description = "Brief explanation of recommended rescue team, hospital, and shelter"
            ),
            "duplicateIndex" to Schema.integer(
                description = "Zero-based index of the most likely duplicate active incident from the candidate list, or -1 if none"
            ),
            "duplicateNote" to Schema.string(
                description = "Explanation if a possible duplicate exists, otherwise empty string"
            )
        )
    )

    private val faceMatchSchema = Schema.obj(
        properties = mapOf(
            "similarityScore" to Schema.double(
                description = "Estimated visual similarity from 0.0 to 1.0 between missing person reference and candidate image"
            ),
            "visualComparisonNotes" to Schema.string(
                description = "Objective visual feature observations (facial structure, clothing, build, hair) noting that human verification is required"
            )
        )
    )

    private fun incidentConfig(level: ThinkingLevel) = generationConfig {
        responseMimeType = "application/json"
        responseSchema = incidentSchema
        maxOutputTokens = 4096
        thinkingConfig = thinkingConfig { thinkingLevel = level }
    }

    private fun faceConfig(level: ThinkingLevel) = generationConfig {
        responseMimeType = "application/json"
        responseSchema = faceMatchSchema
        maxOutputTokens = 4096
        thinkingConfig = thinkingConfig { thinkingLevel = level }
    }

    private fun guidanceConfig(level: ThinkingLevel) = generationConfig {
        maxOutputTokens = 2048
        thinkingConfig = thinkingConfig { thinkingLevel = level }
    }

    private val primaryIncidentModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-4-hydrogen",
            generationConfig = incidentConfig(ThinkingLevel.LOW)
        )
    }

    private val fallbackIncidentModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-3.5-flash-lite",
            generationConfig = incidentConfig(ThinkingLevel.MINIMAL)
        )
    }

    private val primaryFaceModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-4-hydrogen",
            generationConfig = faceConfig(ThinkingLevel.LOW)
        )
    }

    private val fallbackFaceModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-3.5-flash-lite",
            generationConfig = faceConfig(ThinkingLevel.MINIMAL)
        )
    }

    private val primaryGuidanceModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-4-hydrogen",
            generationConfig = guidanceConfig(ThinkingLevel.LOW)
        )
    }

    private val fallbackGuidanceModel by lazy {
        Firebase.ai.generativeModel(
            modelName = "gemini-3.5-flash-lite",
            generationConfig = guidanceConfig(ThinkingLevel.MINIMAL)
        )
    }

    private fun isTransientAiFailure(e: Exception): Boolean {
        if (e is RequestTimeoutException || e is QuotaExceededException) {
            return true
        }
        if (e is ServerException) {
            val message = e.message.orEmpty().lowercase()
            if ("app check" in message || NON_TRANSIENT_HTTP_STATUS_REGEX.containsMatchIn(message)) {
                return false
            }
            return TRANSIENT_HTTP_STATUS_REGEX.containsMatchIn(message) ||
                TRANSIENT_SERVER_ERROR_PHRASES.any { phrase -> phrase in message }
        }
        return false
    }

    private suspend fun <T> runWithFallback(
        primary: GenerativeModel,
        fallback: GenerativeModel,
        block: suspend (GenerativeModel) -> T
    ): T {
        try {
            return withTimeout(PRIMARY_TIMEOUT_MS) { block(primary) }
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            Log.w(TAG, "Primary model timed out after ${PRIMARY_TIMEOUT_MS}ms; failing over", e)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientAiFailure(e)) {
                throw e
            }
            Log.w(TAG, "Primary model transient failure; failing over", e)
        }
        return withTimeout(FALLBACK_TIMEOUT_MS) { block(fallback) }
    }

    suspend fun analyzeIncident(
        title: String,
        selectedCategory: DisasterCategory,
        description: String,
        severityInfo: String,
        affectedPeople: Long,
        locality: String,
        latitude: Double,
        longitude: Double,
        evidenceBitmap: Bitmap?,
        activeIncidents: List<Incident>,
        teams: List<RescueTeam>,
        facilities: List<Facility>,
        settings: SystemSettings,
        isOnline: Boolean
    ): AiIncidentAnalysis {
        // Compute geospatial candidates first (used by both Gemini context and deterministic fallback)
        val rankedTeams = GeoUtils.rankRescueTeams(latitude, longitude, selectedCategory, teams)
        val rankedHospitals = GeoUtils.rankFacilities(latitude, longitude, FacilityType.HOSPITAL, facilities)
        val rankedShelters = GeoUtils.rankFacilities(latitude, longitude, FacilityType.SHELTER, facilities)

        val bestTeam = rankedTeams.firstOrNull()
        val bestHospital = rankedHospitals.firstOrNull()
        val bestShelter = rankedShelters.firstOrNull()

        val nearbyCandidates = activeIncidents
            .filter { it.status != IncidentStatus.MERGED_DUPLICATE.name && it.status != IncidentStatus.RESOLVED.name }
            .map { it to GeoUtils.haversineKm(latitude, longitude, it.latitude, it.longitude) }
            .filter { it.second <= 5.0 }
            .sortedBy { it.second }
            .take(5)

        if (!isOnline || !settings.geminiTriageEnabled) {
            return deterministicFallbackAnalysis(
                title = title,
                category = selectedCategory,
                description = description,
                severityInfo = severityInfo,
                affectedPeople = affectedPeople,
                bestTeam = bestTeam,
                bestHospital = bestHospital,
                bestShelter = bestShelter,
                nearbyCandidates = nearbyCandidates,
                settings = settings,
                notice = if (!isOnline) "Offline deterministic scoring applied" else "Gemini triage disabled in system settings"
            )
        }

        val candidatesText = if (nearbyCandidates.isEmpty()) {
            "None within 5 km."
        } else {
            nearbyCandidates.mapIndexed { index, (inc, distKm) ->
                "[$index] id=${inc.id}, title=${inc.title}, category=${inc.category}, dist=${GeoUtils.formatDistance(distKm)}, desc=${inc.description.take(120)}"
            }.joinToString("\n")
        }

        val resourcesText = buildString {
            appendLine("Top Team: ${bestTeam?.let { "${it.first.teamName} (${GeoUtils.formatDistance(it.second)}, status=${it.first.availabilityStatus}, skills=${it.first.capabilities.joinToString()})" } ?: "None"}")
            appendLine("Top Hospital: ${bestHospital?.let { "${it.first.name} (${GeoUtils.formatDistance(it.second)}, beds=${it.first.availableUnits})" } ?: "None"}")
            appendLine("Top Shelter: ${bestShelter?.let { "${it.first.name} (${GeoUtils.formatDistance(it.second)}, spaces=${it.first.availableUnits})" } ?: "None"}")
        }

        val promptText = """
            You are ResQAI emergency triage intelligence. Analyze this SOS incident and return strict JSON.
            Title: $title
            Reporter Category: ${selectedCategory.name}
            Description: $description
            Severity Info: $severityInfo
            Affected People: $affectedPeople
            Locality: $locality ($latitude, $longitude)
            Scoring Thresholds: CRITICAL >= ${settings.criticalThreshold}, HIGH >= ${settings.highThreshold}, MEDIUM >= ${settings.mediumThreshold}.
            Nearby Active Incidents (within 5km):
            $candidatesText
            Geospatial Resource Candidates:
            $resourcesText
            Provide concise operational triage. Never fabricate unverified facts.
        """.trimIndent()

        return try {
            val jsonString = runWithFallback(primaryIncidentModel, fallbackIncidentModel) { model ->
                val buffer = StringBuilder()
                val inputContent = content {
                    if (evidenceBitmap != null) {
                        image(evidenceBitmap)
                    }
                    text(promptText)
                }
                model.generateContentStream(inputContent).collect { chunk ->
                    buffer.append(chunk.text.orEmpty())
                }
                buffer.toString()
            }

            if (jsonString.isBlank()) {
                return deterministicFallbackAnalysis(
                    title, selectedCategory, description, severityInfo, affectedPeople,
                    bestTeam, bestHospital, bestShelter, nearbyCandidates, settings,
                    "Gemini returned empty output; deterministic fallback used."
                )
            }

            val json = JSONObject(jsonString)
            val aiCategory = DisasterCategory.fromRaw(json.optString("category", selectedCategory.name))
            val score = json.optInt("priorityScore", 60).toLong().coerceIn(0L, 100L)
            val priorityLevel = scoreToPriority(score, settings)
            val summary = json.optString("summary").ifBlank { "$title reported at $locality ($affectedPeople affected)." }
            val indicatorsArr = json.optJSONArray("urgencyIndicators")
            val indicators = if (indicatorsArr != null) {
                (0 until indicatorsArr.length()).mapNotNull { idx ->
                    indicatorsArr.optString(idx).takeIf { it.isNotBlank() }
                }.take(5)
            } else emptyList()
            val confidence = json.optDouble("confidence", 0.82).coerceIn(0.0, 1.0)
            val reason = json.optString("recommendationReason").ifBlank {
                buildGeospatialReason(bestTeam, bestHospital, bestShelter)
            }
            val dupIdx = json.optInt("duplicateIndex", -1)
            val dupIncident = if (settings.autoDuplicateCheck && dupIdx in nearbyCandidates.indices) {
                nearbyCandidates[dupIdx].first
            } else null
            val dupNote = json.optString("duplicateNote").takeIf { it.isNotBlank() && dupIncident != null }

            AiIncidentAnalysis(
                suggestedCategory = aiCategory,
                priorityLevel = priorityLevel,
                priorityScore = score,
                summary = summary,
                urgencyIndicators = indicators,
                confidence = confidence,
                recommendedTeamId = bestTeam?.first?.id,
                recommendedHospitalId = bestHospital?.first?.id,
                recommendedShelterId = bestShelter?.first?.id,
                recommendationReason = reason,
                possibleDuplicateOfId = dupIncident?.id,
                duplicateNote = dupNote,
                aiSource = "GEMINI"
            )
        } catch (e: TimeoutCancellationException) {
            Log.e(TAG, "Gemini incident analysis timed out", e)
            deterministicFallbackAnalysis(
                title, selectedCategory, description, severityInfo, affectedPeople,
                bestTeam, bestHospital, bestShelter, nearbyCandidates, settings,
                "Gemini request timed out; deterministic rule fallback applied."
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "Gemini incident analysis failed", e)
            deterministicFallbackAnalysis(
                title, selectedCategory, description, severityInfo, affectedPeople,
                bestTeam, bestHospital, bestShelter, nearbyCandidates, settings,
                "Gemini unavailable (${e.localizedMessage ?: "error"}); deterministic rule fallback applied."
            )
        }
    }

    suspend fun compareMissingPersonCandidate(
        personName: String,
        physicalDescription: String,
        referenceBitmap: Bitmap?,
        candidateBitmap: Bitmap?,
        candidateNotes: String
    ): AiFaceComparisonResult {
        if (referenceBitmap == null && candidateBitmap == null && candidateNotes.isBlank()) {
            return AiFaceComparisonResult(
                similarityScore = 0.0,
                candidateSummary = "Provide a candidate photo or field observation notes to evaluate similarity.",
                usedGemini = false,
                errorNotice = "Missing candidate evidence"
            )
        }

        val promptText = """
            Compare a missing person record with a newly sighted candidate report for disaster family reunification.
            Missing Person Name: $personName
            Recorded Physical Description: $physicalDescription
            Field Candidate Observation: $candidateNotes
            Evaluate visual and descriptive consistency objectively. Return similarityScore (0.0 to 1.0) and visualComparisonNotes.
            Always emphasize that human authority confirmation is mandatory before confirming identity.
        """.trimIndent()

        return try {
            val jsonString = runWithFallback(primaryFaceModel, fallbackFaceModel) { model ->
                val buffer = StringBuilder()
                val input = content {
                    if (referenceBitmap != null) image(referenceBitmap)
                    if (candidateBitmap != null) image(candidateBitmap)
                    text(promptText)
                }
                model.generateContentStream(input).collect { chunk ->
                    buffer.append(chunk.text.orEmpty())
                }
                buffer.toString()
            }

            if (jsonString.isBlank()) {
                throw IllegalStateException("Gemini returned empty response")
            }

            val json = JSONObject(jsonString)
            val score = json.optDouble("similarityScore", 0.5).coerceIn(0.0, 1.0)
            val notes = json.optString("visualComparisonNotes")
                .ifBlank { "AI candidate review complete. Requires human verification." }

            AiFaceComparisonResult(
                similarityScore = score,
                candidateSummary = notes,
                usedGemini = true
            )
        } catch (e: TimeoutCancellationException) {
            Log.e(TAG, "Face comparison timed out", e)
            fallbackFaceComparison(physicalDescription, candidateNotes, "Gemini timed out; text-similarity fallback used.")
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "Face comparison failed", e)
            fallbackFaceComparison(
                physicalDescription,
                candidateNotes,
                "Gemini vision unavailable (${e.localizedMessage ?: "error"}); text-similarity fallback used."
            )
        }
    }

    fun streamEmergencyGuidance(
        category: DisasterCategory,
        locality: String,
        isOnline: Boolean
    ): Flow<Result<String>> = flow {
        if (!isOnline) {
            emit(Result.success(offlineSafetyGuide(category)))
            return@flow
        }

        val prompt = """
            Provide clear, actionable, concise emergency survival instructions (5 bullet points max) for a citizen experiencing a ${category.label} near ${locality.ifBlank { "their current location" }}.
            Include immediate life-safety actions, evacuation prep, and signal tips.
        """.trimIndent()

        try {
            val buffer = StringBuilder()
            runWithFallback(primaryGuidanceModel, fallbackGuidanceModel) { model ->
                buffer.clear()
                model.generateContentStream(prompt).collect { chunk ->
                    val delta = chunk.text
                    if (!delta.isNullOrEmpty()) {
                        buffer.append(delta)
                        emit(Result.success(buffer.toString()))
                    }
                }
            }
            if (buffer.isBlank()) {
                emit(Result.success(offlineSafetyGuide(category)))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.e(TAG, "Guidance streaming failed", e)
            emit(Result.failure(e))
        }
    }

    private fun fallbackFaceComparison(
        recordedDesc: String,
        candidateNotes: String,
        notice: String
    ): AiFaceComparisonResult {
        val textSim = GeoUtils.jaccardTextSimilarity(recordedDesc, candidateNotes).coerceIn(0.15, 0.85)
        return AiFaceComparisonResult(
            similarityScore = textSim,
            candidateSummary = "Rule-based descriptor match (${(textSim * 100).toInt()}%). Human authority verification required before confirming identity.",
            usedGemini = false,
            errorNotice = notice
        )
    }

    private fun deterministicFallbackAnalysis(
        title: String,
        category: DisasterCategory,
        description: String,
        severityInfo: String,
        affectedPeople: Long,
        bestTeam: Pair<RescueTeam, Double>?,
        bestHospital: Pair<Facility, Double>?,
        bestShelter: Pair<Facility, Double>?,
        nearbyCandidates: List<Pair<Incident, Double>>,
        settings: SystemSettings,
        notice: String
    ): AiIncidentAnalysis {
        val combined = "$title $description $severityInfo".lowercase()
        var score = 25L
        val indicators = mutableListOf<String>()

        if (affectedPeople >= 20) {
            score += 28; indicators.add("Mass casualty/impact ($affectedPeople people)")
        } else if (affectedPeople >= 5) {
            score += 18; indicators.add("Multiple affected ($affectedPeople people)")
        } else if (affectedPeople >= 1) {
            score += 10
        }

        val criticalKeywords = listOf("trapped", "collapse", "unconscious", "bleeding", "rising water", "fire spreading", "gas leak", "explosion", "critical", "urgent", "life")
        criticalKeywords.forEach { kw ->
            if (kw in combined) {
                score += 12
                if (indicators.size < 5) indicators.add("Keyword: $kw")
            }
        }

        if (category in listOf(DisasterCategory.BUILDING_COLLAPSE, DisasterCategory.EARTHQUAKE, DisasterCategory.FIRE)) {
            score += 15
        } else if (category in listOf(DisasterCategory.FLOOD, DisasterCategory.LANDSLIDE, DisasterCategory.CYCLONE)) {
            score += 10
        }

        val finalScore = score.coerceIn(10L, 99L)
        val level = scoreToPriority(finalScore, settings)

        val dupMatch = if (settings.autoDuplicateCheck) {
            nearbyCandidates.firstOrNull { (inc, dist) ->
                dist <= 1.5 && (inc.category == category.name || GeoUtils.jaccardTextSimilarity(inc.description, description) >= 0.28)
            }
        } else null

        return AiIncidentAnalysis(
            suggestedCategory = category,
            priorityLevel = level,
            priorityScore = finalScore,
            summary = "${category.label} incident: $title ($affectedPeople affected). ${severityInfo.take(80)}",
            urgencyIndicators = indicators.ifEmpty { listOf("Standard emergency triage") },
            confidence = 0.68,
            recommendedTeamId = bestTeam?.first?.id,
            recommendedHospitalId = bestHospital?.first?.id,
            recommendedShelterId = bestShelter?.first?.id,
            recommendationReason = buildGeospatialReason(bestTeam, bestHospital, bestShelter),
            possibleDuplicateOfId = dupMatch?.first?.id,
            duplicateNote = dupMatch?.let {
                "Within ${GeoUtils.formatDistance(it.second)} of active ${it.first.category} report (${it.first.title})."
            },
            aiSource = "FALLBACK_RULES",
            errorNotice = notice
        )
    }

    private fun scoreToPriority(score: Long, settings: SystemSettings): PriorityLevel = when {
        score >= settings.criticalThreshold -> PriorityLevel.CRITICAL
        score >= settings.highThreshold -> PriorityLevel.HIGH
        score >= settings.mediumThreshold -> PriorityLevel.MEDIUM
        else -> PriorityLevel.LOW
    }

    private fun buildGeospatialReason(
        team: Pair<RescueTeam, Double>?,
        hospital: Pair<Facility, Double>?,
        shelter: Pair<Facility, Double>?
    ): String {
        val parts = mutableListOf<String>()
        team?.let { parts.add("Nearest unit: ${it.first.teamName} (${GeoUtils.formatDistance(it.second)})") }
        hospital?.let { parts.add("Hospital: ${it.first.name} (${it.first.availableUnits} beds, ${GeoUtils.formatDistance(it.second)})") }
        shelter?.let { parts.add("Shelter: ${it.first.name} (${it.first.availableUnits} spaces, ${GeoUtils.formatDistance(it.second)})") }
        return if (parts.isEmpty()) "Awaiting local facility & team registration." else parts.joinToString(" • ")
    }

    fun offlineSafetyGuide(category: DisasterCategory): String = when (category) {
        DisasterCategory.FLOOD -> "• Move immediately to higher ground or upper floors.\n• Never walk or drive through moving floodwater.\n• Disconnect main electrical power if water enters the structure.\n• Keep emergency kit, drinking water, and charged phone ready.\n• Signal rescuers from windows or rooftops with bright cloth or flashlight."
        DisasterCategory.EARTHQUAKE -> "• DROP, COVER, and HOLD ON under sturdy furniture away from windows.\n• Stay indoors until shaking stops; avoid elevators.\n• If outdoors, move to an open area clear of buildings and power lines.\n• Expect aftershocks and check for gas leaks before using flames.\n• Use text/SOS queue if voice networks are congested."
        DisasterCategory.FIRE -> "• Evacuate immediately; stay low below smoke layer.\n• Feel doors with the back of your hand before opening.\n• Never use elevators; use stairwells.\n• If trapped, seal door gaps with wet cloth and signal from a window.\n• Move upwind to the designated assembly area."
        DisasterCategory.LANDSLIDE -> "• Evacuate immediately if you hear rumbling or see shifting soil/cracks.\n• Move laterally away from the slide path toward stable high ground.\n• Stay alert for secondary slides and flooded debris flows.\n• Avoid river valleys and steep cut slopes."
        DisasterCategory.CYCLONE -> "• Stay inside an interior windowless room on the lowest safe floor.\n• Do not go outside during the calm eye of the storm.\n• Keep away from glass doors and skylights.\n• Monitor official advisories and conserve device battery."
        DisasterCategory.BUILDING_COLLAPSE -> "• Cover mouth and nose with cloth to filter dust.\n• Do not light matches or move heavy debris that could destabilize voids.\n• Tap on pipes or walls rhythmically so rescue teams can locate you.\n• Conserve energy and shout only when rescuers are near."
        DisasterCategory.INDUSTRIAL -> "• Move crosswind/upwind away from smoke or chemical plumes.\n• Close all windows, doors, and HVAC vents if sheltering in place.\n• Rinse exposed skin/eyes with clean water immediately.\n• Follow hazmat perimeter orders from responders."
        DisasterCategory.OTHER -> "• Move to a safe, well-lit location away from immediate hazards.\n• Account for family members and render basic first aid if trained.\n• Keep your GPS and ResQAI SOS queue active.\n• Follow instructions from verified rescue authorities."
    }
}
