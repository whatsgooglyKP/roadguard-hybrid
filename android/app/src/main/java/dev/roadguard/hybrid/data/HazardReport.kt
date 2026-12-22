package dev.roadguard.hybrid.data

/**
 * Firestore document `reports/{id}`.
 *
 * MUST match web/src/shared/types.ts → `HazardReport` exactly (field names + value types):
 *  - timestamps are epoch millis (Long), enums are lowercase snake_case strings,
 *  - optional fields are null.
 * All properties are `var` with defaults so Firestore's toObject() can deserialize.
 */
data class HazardReport(
    var id: String = "",
    var regionId: String = "",
    /** pothole | sinkhole | washout | flooding | downed_tree | signal_outage | debris | other */
    var hazardType: String = HazardType.OTHER,
    /** 1..5 */
    var severity: Int = 1,
    /** ≤ 25 words */
    var summary: String = "",
    /** 0..1 */
    var confidence: Double = 0.0,
    /** Combined passability decision from current clients. */
    var passable: Boolean = true,
    var passabilityReason: String? = null,
    var needsCloudReview: Boolean = false,
    var triageLatencyMs: Long? = null,
    var lat: Double = 0.0,
    var lng: Double = 0.0,
    var locationLabel: String = "",
    var city: String = "",
    /** interstate | expressway | arterial | collector | local */
    var roadClass: String = "local",
    /**
     * Note synced to Firestore. On current Android builds this is the scrubbed
     * text — the raw resident note stays in on-device storage only.
     */
    var residentNote: String = "",
    var scrubbedNote: String? = null,
    var scrubSource: String? = null,
    /** Base64 JPEG (no data: prefix), ≲ 100 KB — stored inline so offline sync handles it. */
    var thumbnailBase64: String? = null,
    /** on_device | in_cloud | rule_based */
    var triageSource: String = Source.ON_DEVICE,
    /** queued | synced | escalated | clustered | work_order | repaired */
    var status: String = Status.QUEUED,
    var stormMode: Boolean = false,
    var createdAtMs: Long = 0L,
    var syncedAtMs: Long? = null,
    var repairedAtMs: Long? = null,
    var escalation: Escalation? = null,
    var clusterId: String? = null,
    var reporterUid: String? = null,
    var deviceModel: String? = null,
)

/** Matches `Escalation` in web/src/shared/types.ts. */
data class Escalation(
    var repairApproach: String = "",
    var costRangeUsd: CostRangeUsd = CostRangeUsd(),
    var spanishSummary: String? = null,
    var source: String = Source.IN_CLOUD,
    var createdAtMs: Long = 0L,
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "repairApproach" to repairApproach,
        "costRangeUsd" to mapOf("low" to costRangeUsd.low, "high" to costRangeUsd.high),
        "spanishSummary" to spanishSummary,
        "source" to source,
        "createdAtMs" to createdAtMs,
    )
}

data class CostRangeUsd(
    var low: Long = 0L,
    var high: Long = 0L,
)

object HazardType {
    const val POTHOLE = "pothole"
    const val SINKHOLE = "sinkhole"
    const val WASHOUT = "washout"
    const val FLOODING = "flooding"
    const val DOWNED_TREE = "downed_tree"
    const val SIGNAL_OUTAGE = "signal_outage"
    const val DEBRIS = "debris"
    const val OTHER = "other"
    val ALL = listOf(POTHOLE, SINKHOLE, WASHOUT, FLOODING, DOWNED_TREE, SIGNAL_OUTAGE, DEBRIS, OTHER)
}

object Status {
    const val QUEUED = "queued"
    const val SYNCED = "synced"
    const val ESCALATED = "escalated"
    const val CLUSTERED = "clustered"
    const val WORK_ORDER = "work_order"
    const val REPAIRED = "repaired"
}

/** Mirrors Firebase AI Logic `InferenceSource` (+ our deterministic fallback). */
object Source {
    const val ON_DEVICE = "on_device"
    const val IN_CLOUD = "in_cloud"
    const val RULE_BASED = "rule_based"
}
