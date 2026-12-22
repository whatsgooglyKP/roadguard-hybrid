package dev.roadguard.hybrid.ai

import dev.roadguard.hybrid.data.HazardType
import dev.roadguard.hybrid.data.Source

/** Deterministic offline fallback when Nano and the cloud are both unreachable. */
object LocalRules {
    data class Fallback(
        val hazardType: String,
        val severity: Int,
        val summary: String,
        val confidence: Double,
        val passable: Boolean,
        val source: String,
    )

    fun guessTypeFromHint(hint: String?): String {
        val h = hint.orEmpty().lowercase()
        return when {
            "sinkhole" in h || "depression" in h -> HazardType.SINKHOLE
            "flood" in h || "water" in h -> HazardType.FLOODING
            "tree" in h || "limb" in h -> HazardType.DOWNED_TREE
            "signal" in h || "light" in h -> HazardType.SIGNAL_OUTAGE
            "washout" in h || "erosion" in h -> HazardType.WASHOUT
            "pothole" in h -> HazardType.POTHOLE
            "debris" in h -> HazardType.DEBRIS
            else -> HazardType.OTHER
        }
    }

    fun fallbackTriage(hint: String?): Fallback = Fallback(
        hazardType = guessTypeFromHint(hint),
        severity = 3,
        summary = "Hazard photo captured offline; AI triage pending.",
        confidence = 0.2,
        passable = true,
        source = Source.RULE_BASED,
    )
}
