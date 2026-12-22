package dev.roadguard.hybrid.ai

import android.graphics.Bitmap
import android.util.Base64
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerationConfig
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import dev.roadguard.hybrid.data.CostRangeUsd
import dev.roadguard.hybrid.data.Escalation
import dev.roadguard.hybrid.data.HazardReport
import dev.roadguard.hybrid.data.HazardType
import dev.roadguard.hybrid.data.RemoteConfigManager
import dev.roadguard.hybrid.data.Source
import kotlin.system.measureTimeMillis
import kotlinx.coroutines.flow.Flow
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * All AI in the Android Field App goes through Firebase AI Logic (`firebase-ai` +
 * `firebase-ai-ondevice`). Routing:
 *
 * | Feature                       | Mode              | Why                                                  |
 * |-------------------------------|-------------------|------------------------------------------------------|
 * | Photo → JSON triage           | PREFER_ON_DEVICE  | works in dead zones/airplane mode; cloud if no Nano  |
 * | Storm Mode passability check  | ONLY_ON_DEVICE    | guaranteed local, zero network during outages        |
 * | Resident safety tip           | PREFER_IN_CLOUD   | better wording online, still answers offline         |
 * | Repair escalation + cost      | ONLY_IN_CLOUD     | needs bigger model; queued until back online         |
 * | Spanish translation           | ONLY_IN_CLOUD     | Nano is only validated for English & Korean          |
 *
 * On-device limits (Android): single-turn, text + ONE Bitmap, ~4,000 input tokens total,
 * keep output < ~256 tokens, foreground only. We downscale photos to stay well under budget.
 */
@OptIn(PublicPreviewAPI::class)
class HybridTriageService(
    private val config: RemoteConfigManager,
) {
    private val ai = Firebase.ai(backend = GenerativeBackend.googleAI())

    // ── Schemas (structured output works on-device and in-cloud) ───────────────────────
    private val triageSchema = Schema.obj(
        mapOf(
            "hazardType" to Schema.enumeration(HazardType.ALL, "Type of road hazard"),
            "severity" to Schema.integer("1 = cosmetic … 5 = road unsafe / closed"),
            "summary" to Schema.string("Max 25 words. What and where on the roadway. No names."),
            "confidence" to Schema.double("0.0 to 1.0 — how sure you are"),
            "passable" to Schema.boolean("true if a normal passenger car can still use the lane; false only if the hazard blocks or makes the lane unsafe."),
        )
    )

    private val passabilitySchema = Schema.obj(
        mapOf(
            "passable" to Schema.boolean("true if a normal passenger car can still get through; false only if the hazard blocks or makes the lane unsafe."),
            "reason" to Schema.string("Max 15 words."),
        )
    )

    private val escalationSchema = Schema.obj(
        mapOf(
            "repairApproach" to Schema.string("1-2 sentences: recommended repair method for a public-works crew."),
            "costLowUsd" to Schema.integer("Low end of a rough repair cost range in USD"),
            "costHighUsd" to Schema.integer("High end of a rough repair cost range in USD"),
        )
    )

    private fun json(schema: Schema): GenerationConfig = generationConfig {
        responseMimeType = "application/json"
        responseSchema = schema
        temperature = 0.2f
    }

    // ── Models (created per call so Remote Config `cloud_model_name` changes apply) ───
    private fun triageModel(): GenerativeModel = ai.generativeModel(
        modelName = config.cloudModelName,
        generationConfig = json(triageSchema),
        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.PREFER_ON_DEVICE),
    )

    private fun stormModel(): GenerativeModel = ai.generativeModel(
        modelName = config.cloudModelName, // unused for ONLY_ON_DEVICE, but required by the API
        generationConfig = json(passabilitySchema),
        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE),
    )

    private fun safetyTipModel(): GenerativeModel = ai.generativeModel(
        modelName = config.cloudModelName,
        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.PREFER_IN_CLOUD),
    )

    private fun escalationModel(): GenerativeModel = ai.generativeModel(
        modelName = config.cloudModelName,
        generationConfig = json(escalationSchema),
        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD),
    )

    private fun translateModel(): GenerativeModel = ai.generativeModel(
        modelName = config.cloudModelName,
        onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_IN_CLOUD),
    )

    // ── On-device model lifecycle (AICore / Gemini Nano) ──────────────────────────────
    // Uses GenerativeModel.onDeviceExtension (firebase-ai 18.x). The older
    // FirebaseAIOnDevice.checkStatus()/download() in firebase-ai-ondevice is deprecated.
    private val lifecycleModel by lazy { triageModel() }

    suspend fun checkOnDeviceStatus(): OnDeviceModelStatus? =
        lifecycleModel.onDeviceExtension?.checkStatus()

    /** Collect to start the download. Null if the on-device extension isn't available. */
    fun downloadOnDeviceModel(): Flow<DownloadStatus>? =
        lifecycleModel.onDeviceExtension?.download()

    /** Loads Nano into memory to cut first-inference latency. */
    suspend fun warmUp() {
        runCatching { lifecycleModel.onDeviceExtension?.warmUp() }
            .onFailure { Log.w(TAG, "warmUp failed", it) }
    }

    // ── 1) Photo → structured triage — PREFER_ON_DEVICE ───────────────────────────────
    data class TriageResult(
        val hazardType: String,
        val severity: Int,
        val summary: String,
        val confidence: Double,
        val passable: Boolean,
        val source: String,
        val latencyMs: Long = 0,
        val modelPassable: Boolean? = null,
    )

    suspend fun triage(photo: Bitmap, residentHint: String?): TriageResult {
        val small = downscale(photo, MAX_MODEL_EDGE_PX)
        val prompt = content {
            image(small)
            text(
                buildString {
                    append("You are a road-hazard triage assistant. Classify the hazard in this photo. ")
                    append("Return JSON with hazardType, severity (1-5), summary (max 25 words), confidence (0-1), passable. ")
                    append("Severity 1 is cosmetic, 5 is the road unsafe or closed. ")
                    append("Set passable to false only if a normal passenger car cannot get through or the lane is unsafe; if unsure, set passable to true.")
                    if (!residentHint.isNullOrBlank()) {
                        // Only a short, non-identifying hint — never the full note.
                        append(" Reporter hint: ").append(residentHint.take(120))
                    }
                }
            )
        }
        return try {
            lateinit var response: com.google.firebase.ai.type.GenerateContentResponse
            val latencyMs = measureTimeMillis {
                response = triageModel().generateContent(prompt)
            }
            val o = JSONObject(response.text.orEmpty().stripFences())
            val guarded = TriageGuardrails.validate(
                hazardType = o.optString("hazardType").ifBlank { null },
                severity = if (o.has("severity")) o.optInt("severity") else null,
                summary = o.optString("summary").ifBlank { null },
                confidence = if (o.has("confidence")) o.optDouble("confidence") else null,
                passable = if (o.has("passable") && o.opt("passable") is Boolean) o.getBoolean("passable") else null,
            )
            if (!guarded.ok || guarded.value == null) {
                Log.w(TAG, "Triage JSON failed guardrails: ${guarded.errors}")
                val fb = LocalRules.fallbackTriage(residentHint)
                return TriageResult(fb.hazardType, fb.severity, fb.summary, fb.confidence, fb.passable, fb.source, latencyMs, fb.passable)
            }
            val v = guarded.value
            TriageResult(
                hazardType = v.hazardType,
                severity = v.severity,
                summary = v.summary.take(200),
                confidence = v.confidence,
                passable = v.passable,
                source = response.inferenceSource.toSourceString(),
                latencyMs = latencyMs,
                modelPassable = v.passable,
            )
        } catch (e: Exception) {
            // No Nano AND no network (or AICore BUSY): deterministic fallback, flagged for cloud later.
            Log.w(TAG, "Hybrid triage failed — using rule-based fallback", e)
            val fb = LocalRules.fallbackTriage(residentHint)
            TriageResult(fb.hazardType, fb.severity, fb.summary, fb.confidence, fb.passable, fb.source, 0, fb.passable)
        }
    }

    // ── 2) Storm Mode passability — ONLY_ON_DEVICE ────────────────────────────────────
    data class PassabilityResult(val passable: Boolean, val reason: String, val ranOnDevice: Boolean, val latencyMs: Long = 0)

    suspend fun stormPassability(photo: Bitmap): PassabilityResult = try {
        lateinit var response: com.google.firebase.ai.type.GenerateContentResponse
        val latencyMs = measureTimeMillis {
            response = stormModel().generateContent(
                content {
                    image(downscale(photo, MAX_MODEL_EDGE_PX))
                    text("Storm Mode: can a normal passenger car get through what is shown? Return JSON {passable, reason}. Set passable to false only if the hazard blocks or makes the lane unsafe for a normal car. If you cannot tell, set passable to true.")
                }
            )
        }
        val o = JSONObject(response.text.orEmpty().stripFences())
        // A missing field is unknown, not impassable.
        PassabilityResult(o.optBoolean("passable", true), o.optString("reason", ""), ranOnDevice = true, latencyMs = latencyMs)
    } catch (e: Exception) {
        // ONLY_ON_DEVICE throws when Nano is unavailable — never silently hit the network.
        Log.w(TAG, "On-device passability unavailable", e)
        PassabilityResult(passable = true, reason = "On-device model unavailable — passability unknown.", ranOnDevice = false)
    }

    // ── 3) Safety tip for the reporter — PREFER_IN_CLOUD ──────────────────────────────
    suspend fun safetyTip(t: TriageResult): Pair<String, String> = try {
        val r = safetyTipModel().generateContent(
            "One short safety tip (max 20 words) for a driver near a severity ${t.severity}/5 ${t.hazardType.replace('_', ' ')}: ${t.summary}"
        )
        r.text.orEmpty().trim() to r.inferenceSource.toSourceString()
    } catch (e: Exception) {
        "Slow down, keep distance, and avoid the hazard if possible." to Source.RULE_BASED
    }

    // ── 4) Cloud escalation — ONLY_IN_CLOUD (call only when online) ───────────────────
    suspend fun escalate(report: HazardReport): Escalation {
        check(config.cloudEnabled) { "Cloud disabled by Remote Config" }
        val r = escalationModel().generateContent(
            """
            Road hazard needing a repair estimate. No personal information is included.
            type=${report.hazardType}; severity=${report.severity}/5; passable=${report.passable};
            summary="${report.summary}"; roadClass=${report.roadClass}.
            Return JSON {repairApproach, costLowUsd, costHighUsd}. Costs are rough planning ranges.
            """.trimIndent()
        )
        val o = JSONObject(r.text.orEmpty().stripFences())
        val spanish = runCatching { translateToSpanish(report.summary) }.getOrNull()
        return Escalation(
            repairApproach = o.optString("repairApproach"),
            costRangeUsd = CostRangeUsd(o.optLong("costLowUsd"), o.optLong("costHighUsd")),
            spanishSummary = spanish,
            source = r.inferenceSource.toSourceString(),
            createdAtMs = System.currentTimeMillis(),
        )
    }

    // ── 5) Spanish — ONLY_IN_CLOUD (Nano is validated for English/Korean only) ────────
    suspend fun translateToSpanish(text: String): String =
        translateModel()
            .generateContent("Translate to clear, neutral Latin American Spanish. Return only the translation:\n$text")
            .text.orEmpty().trim()

    // ── Helpers ───────────────────────────────────────────────────────────────────────
    private fun InferenceSource?.toSourceString(): String = when (this) {
        InferenceSource.ON_DEVICE -> Source.ON_DEVICE
        InferenceSource.IN_CLOUD -> Source.IN_CLOUD
        else -> Source.IN_CLOUD
    }

    private fun String.stripFences(): String =
        trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()

    companion object {
        private const val TAG = "RoadGuard/AI"

        /** Longest edge sent to the model — keeps text + image comfortably inside Nano's 4,000-token budget. */
        const val MAX_MODEL_EDGE_PX = 512

        /** Longest edge for the Firestore thumbnail. */
        const val THUMB_EDGE_PX = 640
        const val THUMB_MAX_BYTES = 100 * 1024

        fun downscale(src: Bitmap, maxEdge: Int): Bitmap {
            val longest = max(src.width, src.height)
            if (longest <= maxEdge) return src
            val scale = maxEdge.toFloat() / longest
            return Bitmap.createScaledBitmap(src, (src.width * scale).roundToInt(), (src.height * scale).roundToInt(), true)
        }

        /** JPEG-compress to ≤ ~100 KB and return Base64 (NO_WRAP, no data: prefix). */
        fun thumbnailBase64(src: Bitmap): String {
            var bmp = downscale(src, THUMB_EDGE_PX)
            var quality = 80
            var bytes: ByteArray
            while (true) {
                val out = ByteArrayOutputStream()
                bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
                bytes = out.toByteArray()
                if (bytes.size <= THUMB_MAX_BYTES) break
                if (quality > 40) {
                    quality -= 10
                } else {
                    bmp = downscale(bmp, (max(bmp.width, bmp.height) * 0.8f).roundToInt())
                }
            }
            return Base64.encodeToString(bytes, Base64.NO_WRAP)
        }
    }
}
