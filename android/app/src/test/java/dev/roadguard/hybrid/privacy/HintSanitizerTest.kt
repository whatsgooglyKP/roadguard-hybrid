package dev.roadguard.hybrid.privacy

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HintSanitizerTest {
    private val note = "Deep pothole, right lane. Call me back — Sam Carter, 407-555-0100."

    @Test
    fun omitsHintWhenNanoIsNotReadyBecausePreferOnDeviceMayHitCloud() {
        assertNull(HintSanitizer.hintFrom(note, nanoReady = false))
    }

    @Test
    fun stripsNameAndPhoneWhenNanoIsReady() {
        val hint = HintSanitizer.hintFrom(note, nanoReady = true)!!
        assertTrue(hint.contains("pothole", ignoreCase = true))
        assertFalse(hint.contains("Sam Carter"))
        assertFalse(hint.contains("407-555-0100"))
        assertFalse(hint.contains("[NAME]"))
        assertFalse(hint.contains("[PHONE]"))
    }

    @Test
    fun stripsEmailFromHint() {
        val hint = HintSanitizer.hintFrom("Washout. Email me at sam.demo@example.com", nanoReady = true)!!
        assertFalse(hint.contains("sam.demo@example.com"))
    }
}
