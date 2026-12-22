package dev.roadguard.hybrid.ai

/**
 * Combined passability decision. Mirrors web/src/lib/passability.ts.
 * Severity ≥ 4 is a hard safety floor; Storm Mode and high-confidence model
 * output can mark a milder hazard impassable.
 */
object Passability {
    const val LOW_CONFIDENCE_REVIEW = 0.6
    private val stormBlocking = setOf("sinkhole", "washout", "flooding", "downed_tree", "debris")

    data class Decision(
        val passable: Boolean,
        val reason: String,
        val needsCloudReview: Boolean,
    )

    fun decide(
        severity: Int,
        hazardType: String,
        confidence: Double,
        stormMode: Boolean = false,
        modelPassable: Boolean? = null,
        stormPassable: Boolean? = null,
        stormRanOnDevice: Boolean = false,
    ): Decision {
        val reasons = mutableListOf<String>()
        var passable = true

        if (severity >= 5) {
            passable = false
            reasons += "severity 5 deterministic rule: road unsafe or closed"
        } else if (severity >= 4) {
            passable = false
            reasons += "severity 4 deterministic rule: lane unsafe"
        }

        if (stormMode && hazardType in stormBlocking && severity >= 3) {
            passable = false
            reasons += "$hazardType severity $severity in Storm Mode"
        }

        if (stormRanOnDevice && stormPassable == false) {
            passable = false
            reasons += "Storm Mode ONLY_ON_DEVICE assessment: not passable"
        }

        if (modelPassable == false && confidence >= LOW_CONFIDENCE_REVIEW && severity >= 3) {
            passable = false
            reasons += "triage model marked the lane unsafe at sufficient confidence"
        }

        val needsCloudReview = confidence < LOW_CONFIDENCE_REVIEW || (stormMode && !stormRanOnDevice)
        if (passable) reasons += "no blocking severity, Storm Mode, or high-confidence model rule"
        return Decision(passable, reasons.joinToString("; "), needsCloudReview)
    }

    fun isImpassable(severity: Int, passable: Boolean, passabilityReason: String?): Boolean {
        if (severity >= 4) return true
        return !passabilityReason.isNullOrBlank() && !passable
    }
}
