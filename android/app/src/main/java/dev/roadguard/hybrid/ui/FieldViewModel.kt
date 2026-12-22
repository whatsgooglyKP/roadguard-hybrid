package dev.roadguard.hybrid.ui

import android.annotation.SuppressLint
import android.app.Application
import android.graphics.Bitmap
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.type.PublicPreviewAPI
import dev.roadguard.hybrid.ai.HybridTriageService
import dev.roadguard.hybrid.ai.Passability
import dev.roadguard.hybrid.data.HazardReport
import dev.roadguard.hybrid.data.RemoteConfigManager
import dev.roadguard.hybrid.data.ReportRepository
import dev.roadguard.hybrid.data.Source
import dev.roadguard.hybrid.data.Status
import dev.roadguard.hybrid.privacy.HintSanitizer
import dev.roadguard.hybrid.privacy.PiiScrubber
import dev.roadguard.hybrid.privacy.RawNoteStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

enum class NanoState { CHECKING, UNAVAILABLE, DOWNLOADABLE, DOWNLOADING, READY, ERROR }

data class LastTriage(
    val reportId: String,
    val result: HybridTriageService.TriageResult,
    val passability: HybridTriageService.PassabilityResult?,
    val safetyTip: String?,
    val safetyTipSource: String?,
    val willEscalate: Boolean,
    val thumbnail: Bitmap,
    val outboundLog: String,
    val passable: Boolean,
    val passabilityReason: String,
)

data class FieldUiState(
    val nano: NanoState = NanoState.CHECKING,
    val downloadedBytes: Long = 0L,
    val totalBytes: Long = 0L,
    val stormMode: Boolean = false,
    val online: Boolean = true,
    val busy: Boolean = false,
    val busyLabel: String = "",
    val note: String = "",
    val last: LastTriage? = null,
    val error: String? = null,
)

// On-device status/download APIs are Firebase AI Logic public preview.
@OptIn(PublicPreviewAPI::class)
class FieldViewModel(app: Application) : AndroidViewModel(app) {
    private val config = RemoteConfigManager()
    private val ai = HybridTriageService(config)
    private val repo = ReportRepository()
    private val rawNotes = RawNoteStore(app)
    private val connectivity = app.getSystemService(ConnectivityManager::class.java)

    private val _ui = MutableStateFlow(FieldUiState())
    val ui: StateFlow<FieldUiState> = _ui.asStateFlow()

    val myReports: StateFlow<ReportRepository.MyReports> =
        repo.observeMyReports().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReportRepository.MyReports())

    private val escalationInFlight = mutableSetOf<String>()

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            _ui.update { it.copy(online = true) }
            viewModelScope.launch {
                config.refresh()
                processSyncAndEscalations()
            }
        }

        override fun onLost(network: Network) {
            _ui.update { it.copy(online = isOnlineNow()) }
        }
    }

    init {
        _ui.update { it.copy(online = isOnlineNow()) }
        connectivity?.registerDefaultNetworkCallback(networkCallback)
        viewModelScope.launch { config.refresh() }
        viewModelScope.launch { refreshNanoStatus() }
        // Whenever our report list changes (e.g. pending writes acknowledged), advance queued → synced
        // and run any pending cloud escalations.
        viewModelScope.launch { myReports.collect { processSyncAndEscalations() } }
    }

    override fun onCleared() {
        runCatching { connectivity?.unregisterNetworkCallback(networkCallback) }
        super.onCleared()
    }

    private fun isOnlineNow(): Boolean {
        val caps = connectivity?.getNetworkCapabilities(connectivity.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    // ── Gemini Nano (AICore) status / download ─────────────────────────────────────────
    suspend fun refreshNanoStatus() {
        val state = try {
            when (ai.checkOnDeviceStatus()) {
                OnDeviceModelStatus.AVAILABLE -> NanoState.READY
                OnDeviceModelStatus.DOWNLOADABLE -> NanoState.DOWNLOADABLE
                OnDeviceModelStatus.DOWNLOADING -> NanoState.DOWNLOADING
                OnDeviceModelStatus.UNAVAILABLE -> NanoState.UNAVAILABLE
                else -> NanoState.UNAVAILABLE
            }
        } catch (e: Exception) {
            Log.w(TAG, "checkStatus failed", e)
            NanoState.ERROR
        }
        _ui.update { it.copy(nano = state) }
        if (state == NanoState.READY) ai.warmUp()
    }

    fun downloadNano() {
        val flow = ai.downloadOnDeviceModel() ?: run {
            _ui.update { it.copy(nano = NanoState.UNAVAILABLE) }
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(nano = NanoState.DOWNLOADING) }
            try {
                flow.collect { s ->
                    when (s) {
                        is DownloadStatus.DownloadStarted -> _ui.update { it.copy(totalBytes = s.bytesToDownload) }
                        is DownloadStatus.DownloadInProgress -> _ui.update { it.copy(downloadedBytes = s.totalBytesDownloaded) }
                        is DownloadStatus.DownloadCompleted -> _ui.update { it.copy(nano = NanoState.READY) }
                        is DownloadStatus.DownloadFailed -> _ui.update { it.copy(nano = NanoState.ERROR, error = "Nano download failed: ${s.exception.message}") }
                    }
                }
            } catch (e: Exception) {
                _ui.update { it.copy(nano = NanoState.ERROR, error = e.message) }
            }
            refreshNanoStatus()
        }
    }

    fun setStormMode(on: Boolean) = _ui.update { it.copy(stormMode = on) }
    fun setNote(text: String) = _ui.update { it.copy(note = text) }
    fun clearError() = _ui.update { it.copy(error = null) }

    // ── Capture → triage → offline-first write ────────────────────────────────────────
    fun onPhoto(photo: Bitmap) {
        viewModelScope.launch {
            val state = _ui.value
            _ui.update { it.copy(busy = true, busyLabel = "Triaging…", error = null) }
            try {
                val location = currentLocation()
                val nanoReady = state.nano == NanoState.READY
                // Omit the hint whenever PREFER_ON_DEVICE could fall back to the cloud.
                val hint = HintSanitizer.hintFrom(state.note, nanoReady)
                val triage = ai.triage(photo, hint)
                val passability = if (state.stormMode) {
                    _ui.update { it.copy(busyLabel = "Storm Mode check (on-device)…") }
                    ai.stormPassability(photo)
                } else null
                val decision = Passability.decide(
                    severity = triage.severity,
                    hazardType = triage.hazardType,
                    confidence = triage.confidence,
                    stormMode = state.stormMode,
                    modelPassable = triage.modelPassable,
                    stormPassable = passability?.passable,
                    stormRanOnDevice = passability?.ranOnDevice == true,
                )
                val (tip, tipSource) = ai.safetyTip(triage)
                val thumb = HybridTriageService.downscale(photo, HybridTriageService.THUMB_EDGE_PX)

                val scrubbed = PiiScrubber.redact(state.note).text
                val reportId = repo.newReportId()
                if (state.note.isNotBlank()) rawNotes.save(reportId, state.note)

                val report = HazardReport(
                    id = reportId,
                    regionId = REGION_ID,
                    hazardType = triage.hazardType,
                    severity = triage.severity,
                    summary = triage.summary,
                    confidence = triage.confidence,
                    passable = decision.passable,
                    passabilityReason = decision.reason,
                    needsCloudReview = decision.needsCloudReview,
                    triageLatencyMs = triage.latencyMs,
                    lat = location?.first ?: 0.0,
                    lng = location?.second ?: 0.0,
                    locationLabel = location?.let { "GPS %.5f, %.5f".format(it.first, it.second) } ?: "Location unavailable",
                    city = "",
                    roadClass = "local",
                    // Scrubbed on the phone. Raw note stays in RawNoteStore and is never written to Firestore.
                    residentNote = scrubbed,
                    scrubbedNote = scrubbed,
                    scrubSource = Source.RULE_BASED,
                    thumbnailBase64 = HybridTriageService.thumbnailBase64(photo),
                    triageSource = triage.source,
                    status = Status.QUEUED,
                    stormMode = state.stormMode,
                    createdAtMs = System.currentTimeMillis(),
                    reporterUid = repo.uid,
                    deviceModel = Build.MODEL,
                )
                repo.submit(report) // lands in local cache instantly, even in airplane mode

                val willEscalate = triage.source == Source.RULE_BASED ||
                    decision.needsCloudReview ||
                    config.needsEscalation(triage.confidence, triage.severity)
                val outbound = buildString {
                    append("Triage hint left the on-device prompt: ")
                    append(if (hint == null) "none (Nano not ready or empty note)" else "\"$hint\"")
                    append(". Firestore fields: hazardType, severity, summary, confidence, passable, ")
                    append("passabilityReason, lat, lng, scrubbedNote, thumbnail. Raw note stayed on this phone.")
                }
                _ui.update {
                    it.copy(
                        busy = false,
                        note = "",
                        last = LastTriage(
                            report.id, triage, passability, tip, tipSource, willEscalate, thumb,
                            outbound, decision.passable, decision.reason,
                        ),
                    )
                }
                if (willEscalate && _ui.value.online) processSyncAndEscalations()
            } catch (e: Exception) {
                Log.e(TAG, "Capture failed", e)
                _ui.update { it.copy(busy = false, error = e.message ?: "Capture failed") }
            }
        }
    }

    /** queued → synced once the server acked; then ONLY_IN_CLOUD escalation for flagged reports. */
    private suspend fun processSyncAndEscalations() {
        val snapshot = myReports.value
        for (r in snapshot.reports) {
            val pending = r.id in snapshot.pendingIds
            // Once the create is acknowledged (not in pendingIds), flip queued → synced.
            // We used to also require !snapshot.fromCache, but isFromCache can stay true
            // when the listener is served from the persistent offline cache — even after
            // the server has the document. That left existing reports stuck on "Syncing…".
            if (!pending && r.status == Status.QUEUED) repo.markSynced(r.id)
        }
        if (!_ui.value.online || !config.cloudEnabled) return
        val toEscalate = snapshot.reports.filter {
            it.escalation == null && it.status != Status.REPAIRED && it.id !in escalationInFlight &&
                (it.triageSource == Source.RULE_BASED || it.needsCloudReview || config.needsEscalation(it.confidence, it.severity))
        }
        for (r in toEscalate) {
            escalationInFlight += r.id
            try {
                val esc = ai.escalate(r)
                repo.saveEscalation(r.id, esc)
            } catch (e: Exception) {
                Log.w(TAG, "Escalation for ${r.id} failed; will retry", e)
                escalationInFlight -= r.id
            }
        }
    }

    @SuppressLint("MissingPermission") // Permission is requested in FieldReportScreen before capture.
    private suspend fun currentLocation(): Pair<Double, Double>? = try {
        val client = LocationServices.getFusedLocationProviderClient(getApplication<Application>())
        val loc = client.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, CancellationTokenSource().token).await()
            ?: client.lastLocation.await()
        loc?.let { it.latitude to it.longitude }
    } catch (e: SecurityException) {
        null
    } catch (e: Exception) {
        Log.w(TAG, "Location unavailable", e)
        null
    }

    companion object {
        private const val TAG = "RoadGuard/VM"
        /** Region-agnostic app; this just groups reports on the demo dashboard. */
        const val REGION_ID = "central-florida"
    }
}
