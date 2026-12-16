package com.example.ui.screens

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.LruCache
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Directions
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.core.GeoUtils
import com.example.data.model.DisasterCategory
import com.example.data.model.Facility
import com.example.data.model.FacilityType
import com.example.data.model.Incident
import com.example.data.model.IncidentStatus
import com.example.data.model.PriorityLevel
import com.example.data.model.RescueTeam
import com.example.data.model.UserRole
import com.example.ui.components.IncidentDetailSheet
import com.example.ui.components.PriorityBadge
import com.example.ui.components.StatusPill
import com.example.ui.components.priorityColor
import com.example.ui.theme.EmergencyRed
import com.example.ui.theme.NavyDeep
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.StatusSuccess
import com.example.ui.viewmodel.ResQViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.Locale
import kotlin.math.PI
import kotlin.math.asinh
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.sinh
import kotlin.math.tan

private object OsmTileCache {
    val cache = LruCache<String, Bitmap>(64)
    val client = OkHttpClient()
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GeospatialMapScreen(
    viewModel: ResQViewModel,
    role: UserRole,
    incidents: List<Incident>,
    teams: List<RescueTeam>,
    facilities: List<Facility>
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isOnline by viewModel.isOnline.collectAsStateWithLifecycle()
    val userLat by viewModel.userLat.collectAsStateWithLifecycle()
    val userLon by viewModel.userLon.collectAsStateWithLifecycle()

    var centerLat by remember { mutableDoubleStateOf(incidents.firstOrNull()?.latitude ?: userLat) }
    var centerLon by remember { mutableDoubleStateOf(incidents.firstOrNull()?.longitude ?: userLon) }
    var zoom by remember { mutableIntStateOf(13) }

    var filterPriority by remember { mutableStateOf<PriorityLevel?>(null) }
    var filterCategory by remember { mutableStateOf<DisasterCategory?>(null) }
    var showClusters by remember { mutableStateOf(true) }
    var selectedIncident by remember { mutableStateOf<Incident?>(null) }
    var inspectSheetIncident by remember { mutableStateOf<Incident?>(null) }

    val filteredIncidents = remember(incidents, filterPriority, filterCategory) {
        incidents.filter { inc ->
            (filterPriority == null || inc.parsedPriority == filterPriority) &&
                (filterCategory == null || inc.parsedCategory == filterCategory) &&
                inc.status != IncidentStatus.MERGED_DUPLICATE.name
        }
    }

    val clusters = remember(filteredIncidents, showClusters) {
        if (showClusters) GeoUtils.clusterIncidents(filteredIncidents, radiusKm = 1.8)
        else filteredIncidents.map { GeoUtils.IncidentCluster(it.latitude, it.longitude, listOf(it), it.priorityScore) }
    }

    val loadedTiles = remember { mutableStateMapOf<String, Bitmap>() }
    var canvasWidthPx by remember { mutableStateOf(1080f) }
    var canvasHeightPx by remember { mutableStateOf(1400f) }

    // Fetch visible OpenStreetMap tiles when online
    LaunchedEffect(centerLat, centerLon, zoom, isOnline) {
        if (!isOnline) return@LaunchedEffect
        val n = 2.0.pow(zoom.toDouble())
        val cx = ((centerLon + 180.0) / 360.0 * n).toInt()
        val latRad = Math.toRadians(centerLat)
        val cy = ((1.0 - asinh(tan(latRad)) / PI) / 2.0 * n).toInt()

        for (dx in -2..2) {
            for (dy in -2..2) {
                val tx = cx + dx
                val ty = cy + dy
                val maxTile = n.toInt()
                if (tx in 0 until maxTile && ty in 0 until maxTile) {
                    val key = "$zoom/$tx/$ty"
                    if (loadedTiles.containsKey(key)) continue
                    val cached = OsmTileCache.cache.get(key)
                    if (cached != null) {
                        loadedTiles[key] = cached
                        continue
                    }
                    scope.launch(Dispatchers.IO) {
                        try {
                            val req = Request.Builder()
                                .url("https://tile.openstreetmap.org/$key.png")
                                .header("User-Agent", "ResQAI-Android/1.0")
                                .build()
                            OsmTileCache.client.newCall(req).execute().use { resp ->
                                if (resp.isSuccessful) {
                                    resp.body?.byteStream()?.use { stream ->
                                        val bmp = BitmapFactory.decodeStream(stream)
                                        if (bmp != null) {
                                            OsmTileCache.cache.put(key, bmp)
                                            withContext(Dispatchers.Main) {
                                                loadedTiles[key] = bmp
                                            }
                                        }
                                    }
                                }
                            }
                        } catch (_: Exception) {
                        }
                    }
                }
            }
        }
    }

    fun latLonToTileCoords(lat: Double, lon: Double, z: Int): Pair<Double, Double> {
        val n = 2.0.pow(z.toDouble())
        val x = (lon + 180.0) / 360.0 * n
        val latRad = Math.toRadians(lat.coerceIn(-85.0, 85.0))
        val y = (1.0 - ln(tan(latRad) + 1.0 / cos(latRad)) / PI) / 2.0 * n
        return x to y
    }

    fun tileCoordsToLatLon(tx: Double, ty: Double, z: Int): Pair<Double, Double> {
        val n = 2.0.pow(z.toDouble())
        val lon = tx / n * 360.0 - 180.0
        val latRad = atan(sinh(PI * (1.0 - 2.0 * ty / n)))
        val lat = Math.toDegrees(latRad)
        return lat to lon
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Filter Bar
        Surface(
            color = MaterialTheme.colorScheme.surface,
            tonalElevation = 2.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    PriorityLevel.entries.forEach { pri ->
                        FilterChip(
                            selected = filterPriority == pri,
                            onClick = { filterPriority = if (filterPriority == pri) null else pri },
                            label = { Text(pri.label, style = MaterialTheme.typography.labelSmall) }
                        )
                    }
                    FilterChip(
                        selected = showClusters,
                        onClick = { showClusters = !showClusters },
                        leadingIcon = { Icon(Icons.Filled.Layers, contentDescription = null, modifier = Modifier.size(14.dp)) },
                        label = { Text("Cluster", style = MaterialTheme.typography.labelSmall) }
                    )
                }
            }
        }

        // Interactive Geospatial Canvas
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            val tileSizePx = 256f
            Canvas(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(zoom) {
                        detectTransformGestures { _, pan, gestureZoom, _ ->
                            val (cx, cy) = latLonToTileCoords(centerLat, centerLon, zoom)
                            val newCx = cx - (pan.x / tileSizePx)
                            val newCy = cy - (pan.y / tileSizePx)
                            val (nLat, nLon) = tileCoordsToLatLon(newCx, newCy, zoom)
                            centerLat = nLat.coerceIn(-80.0, 80.0)
                            centerLon = nLon.coerceIn(-179.0, 179.0)
                            if (gestureZoom > 1.25f && zoom < 17) zoom++
                            else if (gestureZoom < 0.8f && zoom > 4) zoom--
                        }
                    }
                    .pointerInput(clusters, zoom, centerLat, centerLon) {
                        detectTapGestures { tap ->
                            val (cx, cy) = latLonToTileCoords(centerLat, centerLon, zoom)
                            val originX = size.width / 2f - (cx * tileSizePx).toFloat()
                            val originY = size.height / 2f - (cy * tileSizePx).toFloat()

                            val tappedCluster = clusters.minByOrNull { cluster ->
                                val (tx, ty) = latLonToTileCoords(cluster.centerLat, cluster.centerLon, zoom)
                                val sx = originX + (tx * tileSizePx).toFloat()
                                val sy = originY + (ty * tileSizePx).toFloat()
                                val dx = sx - tap.x
                                val dy = sy - tap.y
                                dx * dx + dy * dy
                            }
                            if (tappedCluster != null) {
                                val (tx, ty) = latLonToTileCoords(tappedCluster.centerLat, tappedCluster.centerLon, zoom)
                                val sx = originX + (tx * tileSizePx).toFloat()
                                val sy = originY + (ty * tileSizePx).toFloat()
                                val distSq = (sx - tap.x) * (sx - tap.x) + (sy - tap.y) * (sy - tap.y)
                                if (distSq <= 55f * 55f) {
                                    selectedIncident = tappedCluster.incidents.maxByOrNull { it.priorityScore }
                                }
                            }
                        }
                    }
            ) {
                canvasWidthPx = size.width
                canvasHeightPx = size.height

                // Tactical Navy/Slate fallback background
                drawRect(color = Color(0xFF0E233F))

                val (cx, cy) = latLonToTileCoords(centerLat, centerLon, zoom)
                val originX = size.width / 2f - (cx * tileSizePx).toFloat()
                val originY = size.height / 2f - (cy * tileSizePx).toFloat()

                val minTileX = floor((-originX) / tileSizePx).toInt()
                val maxTileX = floor((size.width - originX) / tileSizePx).toInt()
                val minTileY = floor((-originY) / tileSizePx).toInt()
                val maxTileY = floor((size.height - originY) / tileSizePx).toInt()
                val maxTileBound = 2.0.pow(zoom.toDouble()).toInt()

                for (tx in minTileX..maxTileX) {
                    for (ty in minTileY..maxTileY) {
                        val px = originX + tx * tileSizePx
                        val py = originY + ty * tileSizePx
                        if (tx in 0 until maxTileBound && ty in 0 until maxTileBound) {
                            val bmp = loadedTiles["$zoom/$tx/$ty"]
                            if (bmp != null) {
                                drawImage(
                                    image = bmp.asImageBitmap(),
                                    dstOffset = IntOffset(px.toInt(), py.toInt()),
                                    dstSize = IntSize(tileSizePx.toInt() + 1, tileSizePx.toInt() + 1)
                                )
                            } else {
                                // Offline vector grid cell
                                drawRect(
                                    color = Color(0xFF1A3A63),
                                    topLeft = Offset(px, py),
                                    size = androidx.compose.ui.geometry.Size(tileSizePx, tileSizePx),
                                    style = Stroke(width = 1f)
                                )
                            }
                        }
                    }
                }

                fun toScreen(lat: Double, lon: Double): Offset {
                    val (tx, ty) = latLonToTileCoords(lat, lon, zoom)
                    return Offset(
                        x = originX + (tx * tileSizePx).toFloat(),
                        y = originY + (ty * tileSizePx).toFloat()
                    )
                }

                // Draw route polyline for selected incident -> nearest/assigned team
                selectedIncident?.let { inc ->
                    val incPos = toScreen(inc.latitude, inc.longitude)
                    val assignedTeam = teams.firstOrNull { it.id == inc.assignedTeamId }
                        ?: teams.firstOrNull { it.id == inc.aiRecommendedTeamId }
                    if (assignedTeam != null) {
                        val teamPos = toScreen(assignedTeam.latitude, assignedTeam.longitude)
                        drawLine(
                            color = EmergencyRed,
                            start = teamPos,
                            end = incPos,
                            strokeWidth = 6f,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(16f, 10f))
                        )
                    }
                }

                // Draw Facilities (Hospitals = Blue Cross Circle, Shelters = Teal Square)
                facilities.forEach { fac ->
                    val pos = toScreen(fac.latitude, fac.longitude)
                    val color = if (fac.parsedType == FacilityType.HOSPITAL) Color(0xFF0284C7) else Color(0xFF0F766E)
                    drawCircle(color = Color.White, radius = 15f, center = pos)
                    drawCircle(color = color, radius = 11f, center = pos)
                }

                // Draw Rescue Teams (Green tactical diamonds/circles)
                teams.forEach { team ->
                    val pos = toScreen(team.latitude, team.longitude)
                    drawCircle(color = Color.White, radius = 14f, center = pos)
                    drawCircle(color = StatusSuccess, radius = 10f, center = pos)
                }

                // Draw Disaster Zones & Incident / Cluster Markers
                clusters.forEach { cluster ->
                    val pos = toScreen(cluster.centerLat, cluster.centerLon)
                    val rep = cluster.incidents.maxByOrNull { it.priorityScore } ?: return@forEach
                    val color = priorityColor(rep.parsedPriority)
                    // Affected disaster zone halo
                    drawCircle(color = color.copy(alpha = 0.22f), radius = 48f, center = pos)
                    drawCircle(color = color.copy(alpha = 0.55f), radius = 48f, center = pos, style = Stroke(width = 2f))
                    // Marker pin
                    drawCircle(color = Color.White, radius = if (cluster.incidents.size > 1) 24f else 18f, center = pos)
                    drawCircle(color = color, radius = if (cluster.incidents.size > 1) 20f else 14f, center = pos)
                }

                // User current GPS dot
                val myPos = toScreen(userLat, userLon)
                drawCircle(color = Color.White, radius = 13f, center = myPos)
                drawCircle(color = NavyPrimary, radius = 9f, center = myPos)
            }

            // Legend Overlay
            Surface(
                color = NavyDeep.copy(alpha = 0.88f),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(12.dp)
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = if (isOnline) "OpenStreetMap Live (z=$zoom)" else "Offline Vector Grid (z=$zoom)",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color.White,
                        fontWeight = FontWeight.Bold
                    )
                    Text("• Red/Amber: Incidents  • Green: Rescue Teams", style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.85f))
                    Text("• Blue: Hospitals  • Teal: Shelters", style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.85f))
                }
            }

            // Zoom & Recenter Controls
            Column(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Surface(color = MaterialTheme.colorScheme.surface, shape = RoundedCornerShape(12.dp), shadowElevation = 4.dp) {
                    Column {
                        IconButton(onClick = { if (zoom < 17) zoom++ }, modifier = Modifier.testTag("map_zoom_in")) {
                            Icon(Icons.Filled.Add, contentDescription = "Zoom in")
                        }
                        IconButton(onClick = { if (zoom > 4) zoom-- }, modifier = Modifier.testTag("map_zoom_out")) {
                            Icon(Icons.Filled.Remove, contentDescription = "Zoom out")
                        }
                        IconButton(
                            onClick = {
                                centerLat = incidents.firstOrNull()?.latitude ?: userLat
                                centerLon = incidents.firstOrNull()?.longitude ?: userLon
                            },
                            modifier = Modifier.testTag("map_recenter")
                        ) {
                            Icon(Icons.Filled.MyLocation, contentDescription = "Recenter map")
                        }
                    }
                }
            }

            // Selected Incident Floating Card
            selectedIncident?.let { inc ->
                Card(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(14.dp),
                    shape = MaterialTheme.shapes.large,
                    elevation = CardDefaults.cardElevation(defaultElevation = 8.dp)
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            PriorityBadge(inc.parsedPriority, inc.priorityScore)
                            StatusPill(inc.parsedStatus)
                        }
                        Text(inc.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Text(
                            text = "${inc.locality} • ${String.format(Locale.US, "%.4f, %.4f", inc.latitude, inc.longitude)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(
                                onClick = { inspectSheetIncident = inc },
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Inspect & Actions")
                            }
                            OutlinedButton(
                                onClick = {
                                    val uri = Uri.parse("geo:${inc.latitude},${inc.longitude}?q=${inc.latitude},${inc.longitude}(${Uri.encode(inc.title)})")
                                    context.startActivity(Intent(Intent.ACTION_VIEW, uri))
                                }
                            ) {
                                Icon(Icons.Filled.Directions, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Directions")
                            }
                        }
                    }
                }
            }
        }
    }

    if (inspectSheetIncident != null) {
        IncidentDetailSheet(
            incident = inspectSheetIncident!!,
            role = role,
            teams = teams,
            facilities = facilities,
            viewModel = viewModel,
            onDismiss = { inspectSheetIncident = null }
        )
    }
}
