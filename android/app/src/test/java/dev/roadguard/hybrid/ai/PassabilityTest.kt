package dev.roadguard.hybrid.ai

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PassabilityTest {
    @Test
    fun severityFourIsImpassableEvenIfModelSaidPassable() {
        val d = Passability.decide(severity = 4, hazardType = "pothole", confidence = 0.9, modelPassable = true)
        assertFalse(d.passable)
    }

    @Test
    fun stormModeOnDeviceNotPassableMarksSeverityThreeImpassable() {
        val d = Passability.decide(
            severity = 3,
            hazardType = "flooding",
            confidence = 0.8,
            stormMode = true,
            stormRanOnDevice = true,
            stormPassable = false,
        )
        assertFalse(d.passable)
        assertTrue(d.reason.contains("Storm Mode"))
    }

    @Test
    fun lowConfidenceFlagsCloudReview() {
        val d = Passability.decide(severity = 2, hazardType = "pothole", confidence = 0.4, modelPassable = true)
        assertTrue(d.needsCloudReview)
        assertTrue(d.passable)
    }

    @Test
    fun mildConfidentPotholeStaysPassable() {
        val d = Passability.decide(severity = 2, hazardType = "pothole", confidence = 0.9, modelPassable = true)
        assertTrue(d.passable)
        assertFalse(d.needsCloudReview)
    }
}
