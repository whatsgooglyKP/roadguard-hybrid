/**
 * Deterministic, local PII redaction rules.
 *
 * Used two ways:
 *  1. Defense-in-depth post-filter on Gemini Nano's ONLY_ON_DEVICE scrub output.
 *  2. Local fallback when the on-device model is unavailable (still never leaves the browser).
 *
 * The Android Field App ports the same rules in `PiiScrubber.kt` so resident notes
 * are scrubbed on the phone before anything is written to Firestore.
 */
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g
// "— Jordan Rivera", "I am Priya Natarajan", "Contact Alicia Gomez", "Neighbor Luis Herrera", "Witness: Grace Kim"
const NAME_CUE =
  /(?:(?:I am|I'm|[Mm]y name is|name is|[Cc]all|[Cc]ontact|[Rr]eported by|owner of [^,.]+,|[Nn]eighbor|[Ww]itness:?|from|by|—|-)\s+)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\b/g
// "Jordan Rivera, 407-..." (capitalized pair immediately before a phone/email)
// Runs after phone/email replacement, so it looks ahead for the placeholders.
const NAME_BEFORE_CONTACT = /\b([A-Z][a-z]+\s+[A-Z][a-z]+)(?=[,\s(]+(?:cell\s+|text\s+|at\s+)?(?:\[PHONE\]|\[EMAIL\]))/g
// House-number street addresses: "123 Oak Street", "45 N Orange Ave"
const ADDRESS =
  /\b\d{1,5}\s+(?:[NSEW]\.?\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Cir|Circle|Hwy|Highway|Pkwy|Parkway|Ter|Terrace|Pl|Place)\b\.?/g

export interface RedactionResult {
  text: string
  removed: number
}

export function redactPiiLocally(input: string): RedactionResult {
  let removed = 0
  const count = (re: RegExp, s: string) => (s.match(re) ?? []).length
  let text = input
  removed += count(EMAIL, text)
  text = text.replace(EMAIL, '[EMAIL]')
  removed += count(PHONE, text)
  text = text.replace(PHONE, '[PHONE]')
  removed += count(ADDRESS, text)
  text = text.replace(ADDRESS, '[ADDRESS]')
  text = text.replace(NAME_BEFORE_CONTACT, () => {
    removed++
    return '[NAME]'
  })
  text = text.replace(NAME_CUE, (match, name: string) => {
    removed++
    return match.replace(name, '[NAME]')
  })
  return { text, removed }
}

/** True if the text still looks like it contains a phone number or email. */
export function stillHasContactPii(text: string): boolean {
  return new RegExp(PHONE.source).test(text) || new RegExp(EMAIL.source).test(text)
}

/**
 * Short, non-identifying hint for a model prompt. Always run through the
 * local scrubber so names, phones, emails, and street addresses cannot leak
 * if PREFER_ON_DEVICE later falls back to the cloud.
 */
export function hintFromNote(note: string, maxLen = 120): string {
  return redactPiiLocally(note)
    .text.replace(/\[(?:NAME|PHONE|EMAIL|ADDRESS)\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}
