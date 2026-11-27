package dev.roadguard.hybrid.data

import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.remoteconfig.FirebaseRemoteConfig
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.tasks.await

/**
 * Typed access to the Remote Config template in /remoteconfig.template.json.
 * Defaults are baked in so the app behaves correctly on first launch in airplane mode.
 */
class RemoteConfigManager(
    private val rc: FirebaseRemoteConfig = Firebase.remoteConfig,
) {
    init {
        rc.setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 300 })
        rc.setDefaultsAsync(DEFAULTS)
    }

    suspend fun refresh() {
        try {
            rc.fetchAndActivate().await()
        } catch (e: Exception) {
            Log.w("RoadGuard", "Remote Config fetch failed (offline?) — using cached/default values", e)
        }
    }

    /** Below this on-device confidence, a report is escalated to the cloud (ONLY_IN_CLOUD). */
    val confidenceEscalationThreshold: Double get() = rc.getDouble(KEY_CONFIDENCE)

    /** At/above this severity, always escalate for a cloud repair estimate. */
    val autoEscalateMinSeverity: Int get() = rc.getLong(KEY_MIN_SEVERITY).toInt()

    /** Cloud model for the in-cloud half of hybrid calls. */
    val cloudModelName: String get() = rc.getString(KEY_MODEL).ifBlank { DEFAULT_MODEL }

    /** Kill switch for all cloud-only features. */
    val cloudEnabled: Boolean get() = rc.getBoolean(KEY_CLOUD_ENABLED)

    fun needsEscalation(confidence: Double, severity: Int): Boolean =
        confidence < confidenceEscalationThreshold || severity >= autoEscalateMinSeverity

    companion object {
        const val KEY_CONFIDENCE = "confidence_escalation_threshold"
        const val KEY_MIN_SEVERITY = "auto_escalate_min_severity"
        const val KEY_MODEL = "cloud_model_name"
        const val KEY_CLOUD_ENABLED = "cloud_enabled"
        const val DEFAULT_MODEL = "gemini-3.5-flash-lite"

        val DEFAULTS: Map<String, Any> = mapOf(
            KEY_CONFIDENCE to 0.6,
            KEY_MIN_SEVERITY to 4L,
            KEY_MODEL to DEFAULT_MODEL,
            KEY_CLOUD_ENABLED to true,
        )
    }
}
