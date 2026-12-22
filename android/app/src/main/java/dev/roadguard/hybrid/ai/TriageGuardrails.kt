package dev.roadguard.hybrid.ai

import dev.roadguard.hybrid.data.HazardType

/** Validates model triage JSON against allowed enums and numeric bounds. */
object TriageGuardrails {
    data class ValidTriage(
        val hazardType: String,
        val severity: Int,
        val summary: String,
        val confidence: Double,
        val passable: Boolean,
    )

    data class Outcome(val ok: Boolean, val value: ValidTriage?, val errors: List<String>)

    fun validate(
        hazardType: String?,
        severity: Int?,
        summary: String?,
        confidence: Double?,
        passable: Boolean?,
    ): Outcome {
        val errors = mutableListOf<String>()
        if (hazardType == null || hazardType !in HazardType.ALL) {
            errors += "hazardType must be one of ${HazardType.ALL.joinToString()}"
        }
        if (severity == null || severity !in 1..5) errors += "severity must be an integer from 1 to 5"
        val trimmed = summary?.trim().orEmpty()
        if (trimmed.isEmpty()) errors += "summary must be a non-empty string"
        if (trimmed.length > 400) errors += "summary must be ≤ 400 characters"
        if (confidence == null || confidence.isNaN() || confidence < 0.0 || confidence > 1.0) {
            errors += "confidence must be a number from 0 to 1"
        }
        if (passable == null) errors += "passable must be a boolean"

        if (errors.isNotEmpty()) return Outcome(false, null, errors)
        return Outcome(true, ValidTriage(hazardType!!, severity!!, trimmed.take(400), confidence!!, passable!!), emptyList())
    }
}
