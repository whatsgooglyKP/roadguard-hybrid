package dev.roadguard.hybrid.privacy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PiiScrubberTest {
    @Test
    fun redactsEmailPhoneAndCuedName() {
        val out = PiiScrubber.redact("Call me back — Jordan Rivera, 407-555-0142.").text
        assertTrue(out.contains("[NAME]"))
        assertTrue(out.contains("[PHONE]"))
        assertFalse(out.contains("Jordan Rivera"))
        assertFalse(out.contains("407-555-0142"))
    }

    @Test
    fun redactsEmail() {
        val out = PiiScrubber.redact("Low light. — Marcus Bell (marcus.bell.demo@example.com)").text
        assertTrue(out.contains("[EMAIL]"))
        assertFalse(out.contains("marcus.bell.demo@example.com"))
        assertFalse(PiiScrubber.stillHasContactPii(out))
    }

    @Test
    fun redactsStreetAddress() {
        val out = PiiScrubber.redact("Hole in front of 418 Oak Street after rain.").text
        assertTrue(out.contains("[ADDRESS]"))
        assertFalse(out.contains("418 Oak Street"))
    }

    @Test
    fun leavesPlainHazardNoteAlone() {
        val note = "Bus stop splash zone when it rains."
        assertEquals(note, PiiScrubber.redact(note).text)
        assertEquals(0, PiiScrubber.redact(note).removed)
    }
}
