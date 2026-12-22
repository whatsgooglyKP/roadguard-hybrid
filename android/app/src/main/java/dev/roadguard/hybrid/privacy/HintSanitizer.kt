package dev.roadguard.hybrid.privacy

/**
 * Builds the short reporter hint sent with photo triage.
 *
 * PREFER_ON_DEVICE can fall back to the cloud when Nano is not ready, so the
 * hint is omitted entirely unless the on-device model is READY. Even then the
 * note is scrubbed of names, phones, emails, and street addresses.
 */
object HintSanitizer {
    fun hintFrom(note: String, nanoReady: Boolean, maxLen: Int = 120): String? {
        if (!nanoReady) return null
        if (note.isBlank()) return null
        val scrubbed = PiiScrubber.redact(note).text
            .replace(Regex("""\[(?:NAME|PHONE|EMAIL|ADDRESS)]"""), "")
            .replace(Regex("""\s+"""), " ")
            .trim()
            .take(maxLen)
        return scrubbed.ifBlank { null }
    }
}
