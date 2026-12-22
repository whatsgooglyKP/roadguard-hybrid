package dev.roadguard.hybrid.ai

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalRulesAndGuardrailsTest {
    @Test
    fun fallbackGuessesSinkholeAndStaysRuleBased() {
        val t = LocalRules.fallbackTriage("big sinkhole opening")
        assertEquals("sinkhole", t.hazardType)
        assertEquals("rule_based", t.source)
        assertEquals(0.2, t.confidence, 0.0)
        assertEquals(3, t.severity)
    }

    @Test
    fun guardrailsAcceptValidTriage() {
        val v = TriageGuardrails.validate("pothole", 4, "Deep pothole in the right lane.", 0.82, false)
        assertTrue(v.ok)
        assertEquals("pothole", v.value?.hazardType)
    }

    @Test
    fun guardrailsRejectUnknownTypeAndOutOfRangeNumbers() {
        assertFalse(TriageGuardrails.validate("meteor", 4, "x", 0.5, true).ok)
        assertFalse(TriageGuardrails.validate("pothole", 9, "x", 0.5, true).ok)
        assertFalse(TriageGuardrails.validate("pothole", 3, "x", 1.4, true).ok)
        assertFalse(TriageGuardrails.validate("pothole", 3, "", 0.5, true).ok)
        assertFalse(TriageGuardrails.validate("pothole", 3, "x", 0.5, null).ok)
    }
}
