package com.example.core

import com.example.data.model.DisasterCategory
import com.example.data.model.Facility
import com.example.data.model.FacilityStatus
import com.example.data.model.FacilityType
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.RescueTeam
import com.example.data.model.TeamAvailability
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

object GeoUtils {
    private const val EARTH_RADIUS_KM = 6371.0

    fun haversineKm(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val a = sin(dLat / 2).pow(2) +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2).pow(2)
        val c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return EARTH_RADIUS_KM * c
    }

    fun formatDistance(km: Double): String {
        return if (km < 1.0) "${(km * 1000).toInt()} m" else String.format("%.1f km", km)
    }

    fun estimateEtaMinutes(km: Double, speedKmh: Double = 38.0): Int {
        return ((km / speedKmh) * 60.0).toInt().coerceAtLeast(2)
    }

    fun rankRescueTeams(
        incidentLat: Double,
        incidentLon: Double,
        category: DisasterCategory,
        teams: List<RescueTeam>
    ): List<Pair<RescueTeam, Double>> {
        return teams
            .filter { it.parsedAvailability != TeamAvailability.OFF_DUTY }
            .sortedWith(
                compareByDescending<RescueTeam> { it.parsedAvailability == TeamAvailability.AVAILABLE }
                    .thenByDescending { team ->
                        team.capabilities.any { cap ->
                            cap.contains(category.name, ignoreCase = true) ||
                                cap.contains("ALL", ignoreCase = true) ||
                                cap.contains("MEDICAL", ignoreCase = true)
                        }
                    }
                    .thenBy { haversineKm(incidentLat, incidentLon, it.latitude, it.longitude) }
            )
            .map { it to haversineKm(incidentLat, incidentLon, it.latitude, it.longitude) }
    }

    fun rankFacilities(
        incidentLat: Double,
        incidentLon: Double,
        type: FacilityType,
        facilities: List<Facility>
    ): List<Pair<Facility, Double>> {
        return facilities
            .filter { it.parsedType == type && it.parsedStatus != FacilityStatus.CLOSED }
            .sortedWith(
                compareByDescending<Facility> { it.availableUnits > 0 }
                    .thenBy { haversineKm(incidentLat, incidentLon, it.latitude, it.longitude) }
            )
            .map { it to haversineKm(incidentLat, incidentLon, it.latitude, it.longitude) }
    }

    data class IncidentCluster(
        val centerLat: Double,
        val centerLon: Double,
        val incidents: List<Incident>,
        val maxPriorityScore: Long
    )

    fun clusterIncidents(
        incidents: List<Incident>,
        radiusKm: Double = 2.0
    ): List<IncidentCluster> {
        val active = incidents.filter { it.parsedStatus != IncidentStatus.MERGED_DUPLICATE }
        val visited = BooleanArray(active.size)
        val clusters = mutableListOf<IncidentCluster>()
        for (i in active.indices) {
            if (visited[i]) continue
            visited[i] = true
            val group = mutableListOf(active[i])
            for (j in i + 1 until active.size) {
                if (!visited[j]) {
                    val dist = haversineKm(
                        active[i].latitude, active[i].longitude,
                        active[j].latitude, active[j].longitude
                    )
                    if (dist <= radiusKm) {
                        visited[j] = true
                        group.add(active[j])
                    }
                }
            }
            val avgLat = group.map { it.latitude }.average()
            val avgLon = group.map { it.longitude }.average()
            val maxScore = group.maxOf { it.priorityScore }
            clusters.add(IncidentCluster(avgLat, avgLon, group, maxScore))
        }
        return clusters
    }

    fun jaccardTextSimilarity(a: String, b: String): Double {
        val tokensA = a.lowercase().split(Regex("\\W+")).filter { it.length > 2 }.toSet()
        val tokensB = b.lowercase().split(Regex("\\W+")).filter { it.length > 2 }.toSet()
        if (tokensA.isEmpty() || tokensB.isEmpty()) return 0.0
        val intersection = tokensA.intersect(tokensB).size.toDouble()
        val union = tokensA.union(tokensB).size.toDouble()
        return intersection / union
    }
}
