package dev.roadguard.hybrid.ui

import android.Manifest
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.exifinterface.media.ExifInterface
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.roadguard.hybrid.data.HazardReport
import dev.roadguard.hybrid.data.Source
import dev.roadguard.hybrid.data.Status
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun FieldReportScreen(vm: FieldViewModel) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    val mine by vm.myReports.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var pendingUri by remember { mutableStateOf<Uri?>(null) }

    fun handleUri(uri: Uri) {
        scope.launch {
            val bmp = withContext(Dispatchers.IO) { loadBitmap(context, uri, maxEdge = 1280) }
            if (bmp != null) vm.onPhoto(bmp)
        }
    }

    val takePicture = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val uri = pendingUri
        if (ok && uri != null) handleUri(uri)
    }
    val pickPhoto = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) handleUri(uri)
    }
    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted[Manifest.permission.CAMERA] == true) {
            val uri = newCaptureUri(context)
            pendingUri = uri
            takePicture.launch(uri)
        }
    }

    Scaffold(containerColor = MaterialTheme.colorScheme.background) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Spacer(Modifier.height(8.dp))
                Text("RoadGuard Hybrid", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = Color.White)
                Text("Field App · works when the towers don't", color = Slate400, fontSize = 13.sp)
            }

            item { StatusRow(ui.online, mine.pendingCount) }
            item { NanoCard(ui, onDownload = vm::downloadNano) }

            item {
                Card(colors = CardDefaults.cardColors(containerColor = if (ui.stormMode) Color(0xFF3B2A06) else Slate800)) {
                    Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("⛈️ Storm Mode", fontWeight = FontWeight.SemiBold, color = if (ui.stormMode) Amber else Color.White)
                            Text("Adds an ONLY_ON_DEVICE passability check — no network needed.", color = Slate400, fontSize = 12.sp)
                        }
                        Switch(checked = ui.stormMode, onCheckedChange = vm::setStormMode)
                    }
                }
            }

            item {
                OutlinedTextField(
                    value = ui.note,
                    onValueChange = vm::setNote,
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Optional note (e.g. \"deep pothole, right lane\")") },
                    supportingText = { Text("Notes are scrubbed on this phone before sync. Raw text never goes to Firestore.", fontSize = 11.sp) },
                    minLines = 2,
                )
            }

            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            permissions.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                        },
                        enabled = !ui.busy,
                        modifier = Modifier.weight(1f).height(56.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Amber, contentColor = Slate900),
                    ) {
                        Icon(Icons.Filled.CameraAlt, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Capture hazard", fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = { pickPhoto.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                        enabled = !ui.busy,
                        modifier = Modifier.height(56.dp),
                    ) {
                        Icon(Icons.Filled.PhotoLibrary, contentDescription = "Pick photo")
                    }
                }
            }

            if (ui.busy) item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(8.dp))
                    Text(ui.busyLabel, color = Slate400)
                }
            }

            ui.error?.let { err -> item { Text("⚠ $err", color = Red, fontSize = 13.sp) } }

            ui.last?.let { last ->
                item {
                    val live = mine.reports.firstOrNull { it.id == last.reportId }
                    TriageCard(last, live, pending = last.reportId in mine.pendingIds)
                }
            }

            if (mine.reports.isNotEmpty()) {
                item { Text("My reports", fontWeight = FontWeight.SemiBold, color = Color.White) }
                items(mine.reports, key = { it.id }) { r -> ReportRow(r, pending = r.id in mine.pendingIds) }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun StatusRow(online: Boolean, pending: Int) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Chip(
            text = if (online) "Online" else "Offline — reports queue locally",
            color = if (online) Emerald else Amber,
            icon = if (!online) Icons.Filled.CloudOff else null,
        )
        if (pending > 0) Chip("$pending queued → will sync", Amber)
        else Chip("All synced", Slate400)
    }
}

@Composable
private fun NanoCard(ui: FieldUiState, onDownload: () -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = Slate800)) {
        Column(Modifier.fillMaxWidth().padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Gemini Nano (on-device)", fontWeight = FontWeight.SemiBold, color = Color.White, modifier = Modifier.weight(1f))
                val (label, color) = when (ui.nano) {
                    NanoState.CHECKING -> "Checking…" to Slate400
                    NanoState.READY -> "Ready" to Emerald
                    NanoState.DOWNLOADABLE -> "Downloadable" to Sky
                    NanoState.DOWNLOADING -> "Downloading" to Amber
                    NanoState.UNAVAILABLE -> "Unavailable" to Slate400
                    NanoState.ERROR -> "Error" to Red
                }
                Chip(label, color)
            }
            when (ui.nano) {
                NanoState.DOWNLOADABLE -> {
                    Spacer(Modifier.height(8.dp))
                    Button(onClick = onDownload) { Text("Download on-device model") }
                }
                NanoState.DOWNLOADING -> {
                    Spacer(Modifier.height(8.dp))
                    if (ui.totalBytes > 0) {
                        LinearProgressIndicator(progress = { (ui.downloadedBytes.toFloat() / ui.totalBytes).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                    } else {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    }
                }
                NanoState.UNAVAILABLE -> Text("Triage will use the cloud model (PREFER_ON_DEVICE fallback).", color = Slate400, fontSize = 12.sp)
                else -> {}
            }
        }
    }
}

@Composable
private fun TriageCard(last: LastTriage, live: HazardReport?, pending: Boolean) {
    val r = last.result
    Card(colors = CardDefaults.cardColors(containerColor = Slate800)) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Image(
                    bitmap = last.thumbnail.asImageBitmap(),
                    contentDescription = "Hazard photo",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(72.dp).clip(RoundedCornerShape(10.dp)),
                )
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SeverityBox(r.severity)
                        Spacer(Modifier.width(8.dp))
                        Text(r.hazardType.replace('_', ' ').replaceFirstChar { it.uppercase() }, fontWeight = FontWeight.Bold, color = Color.White)
                    }
                    Spacer(Modifier.height(4.dp))
                    SourceChip(r.source, r.latencyMs)
                }
            }
            Text(r.summary, color = Color.White)
            Text(
                "Confidence ${(r.confidence * 100).toInt()}% · ${if (last.passable) "Passable" else "⛔ Not passable"}",
                color = Slate400, fontSize = 12.sp,
            )
            Text(last.passabilityReason, color = Slate400, fontSize = 11.sp)
            last.passability?.let { p ->
                Text(
                    (if (p.ranOnDevice) "📱 Storm check (on-device, ${p.latencyMs} ms): " else "Storm check unavailable: ") + p.reason,
                    color = Amber, fontSize = 12.sp,
                )
            }
            Text("Under the hood: ${last.outboundLog}", color = Slate400, fontSize = 11.sp)
            last.safetyTip?.let { tip ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Tip: $tip", color = Slate400, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    last.safetyTipSource?.let { SourceChip(it) }
                }
            }
            val status = live?.status ?: Status.QUEUED
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StatusChip(status, pending)
                if (last.willEscalate && live?.escalation == null) Chip("☁️ Cloud escalation queued", Fuchsia)
            }
            live?.escalation?.let { e ->
                Text("☁️ ${e.repairApproach}", color = Color.White, fontSize = 13.sp)
                Text("Est. $${e.costRangeUsd.low}–$${e.costRangeUsd.high} (rough)", color = Slate400, fontSize = 12.sp)
                e.spanishSummary?.let { Text("🇪🇸 $it", color = Slate400, fontSize = 12.sp) }
            }
        }
    }
}

@Composable
private fun ReportRow(r: HazardReport, pending: Boolean) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Slate900).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SeverityBox(r.severity)
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(r.summary, color = Color.White, fontSize = 13.sp, maxLines = 2)
            Spacer(Modifier.height(4.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                SourceChip(r.triageSource, r.triageLatencyMs)
                StatusChip(r.status, pending)
            }
        }
    }
}

@Composable
private fun StatusChip(status: String, pending: Boolean) {
    when {
        status == Status.REPAIRED -> Chip("Repaired ✓", Emerald)
        pending -> Chip("Queued (offline)", Amber)
        status == Status.ESCALATED -> Chip("Escalated", Fuchsia)
        // "queued" on the document only means the status field has not been flipped yet.
        // If this report is not in the pending-write set, Firestore already accepted the
        // create, so show Synced even before that field catches up (and while fromCache
        // is still true). "Syncing…" was misleading next to the "All synced" chip.
        status == Status.QUEUED -> Chip("Synced", Sky)
        else -> Chip(status.replace('_', ' ').replaceFirstChar { it.uppercase() }, Sky)
    }
}

@Composable
private fun SourceChip(source: String, latencyMs: Long? = null): Unit {
    val suffix = latencyMs?.let { " · ${it} ms" }.orEmpty()
    when (source) {
        Source.ON_DEVICE -> Chip("📱 On-Device$suffix", Emerald)
        Source.IN_CLOUD -> Chip("☁️ Cloud$suffix", Sky)
        else -> Chip("⚙️ Rules$suffix", Slate400)
    }
}

@Composable
private fun SeverityBox(severity: Int) {
    Box(
        Modifier.size(26.dp).clip(RoundedCornerShape(6.dp)).background(SeverityColors[(severity - 1).coerceIn(0, 4)]),
        contentAlignment = Alignment.Center,
    ) { Text("$severity", color = Slate900, fontWeight = FontWeight.Bold, fontSize = 13.sp) }
}

@Composable
private fun Chip(text: String, color: Color, icon: ImageVector? = null) {
    Row(
        Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.15f)).padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(14.dp), tint = color)
            Spacer(Modifier.width(4.dp))
        }
        Text(text, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}

// ── Photo helpers ─────────────────────────────────────────────────────────────────────

private fun newCaptureUri(context: Context): Uri {
    val dir = File(context.cacheDir, "captures").apply { mkdirs() }
    val file = File(dir, "hazard_${System.currentTimeMillis()}.jpg")
    return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
}

/** Decode with inSampleSize (memory-safe) and apply EXIF rotation. */
private fun loadBitmap(context: Context, uri: Uri, maxEdge: Int): Bitmap? = runCatching {
    val resolver = context.contentResolver
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxEdge) sample *= 2
    val bmp = resolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: return null
    val rotation = resolver.openInputStream(uri)?.use {
        when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }
    } ?: 0f
    if (rotation == 0f) bmp else Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(rotation) }, true)
}.getOrNull()
