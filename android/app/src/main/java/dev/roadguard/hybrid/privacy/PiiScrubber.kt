package dev.roadguard.hybrid.privacy

/**
 * Deterministic PII redaction ported from web/src/lib/pii.ts.
 * Runs on the phone at capture so raw resident notes never sync to Firestore.
 */
object PiiScrubber {
    private val phone = Regex("""(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b""")
    private val email = Regex("""\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b""")
    private val nameCue = Regex(
        """(?:(?:I am|I'm|[Mm]y name is|name is|[Cc]all|[Cc]ontact|[Rr]eported by|owner of [^,.]+,|[Nn]eighbor|[Ww]itness:?|from|by|—|-)\s+)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\b""",
    )
    private val nameBeforeContact = Regex(
        """\b([A-Z][a-z]+\s+[A-Z][a-z]+)(?=[,\s(]+(?:cell\s+|text\s+|at\s+)?(?:\[PHONE]|\[EMAIL]))""",
    )
    private val address = Regex(
        """\b\d{1,5}\s+(?:[NSEW]\.?\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Cir|Circle|Hwy|Highway|Pkwy|Parkway|Ter|Terrace|Pl|Place)\b\.?""",
    )

    data class Result(val text: String, val removed: Int)

    fun redact(input: String): Result {
        var removed = 0
        fun count(re: Regex, s: String) = re.findAll(s).count()
        var text = input
        removed += count(email, text)
        text = email.replace(text, "[EMAIL]")
        removed += count(phone, text)
        text = phone.replace(text, "[PHONE]")
        removed += count(address, text)
        text = address.replace(text, "[ADDRESS]")
        text = nameBeforeContact.replace(text) {
            removed++
            "[NAME]"
        }
        text = nameCue.replace(text) { m ->
            removed++
            m.value.replace(m.groupValues[1], "[NAME]")
        }
        return Result(text, removed)
    }

    fun stillHasContactPii(text: String): Boolean = phone.containsMatchIn(text) || email.containsMatchIn(text)
}
