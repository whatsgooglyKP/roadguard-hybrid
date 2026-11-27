/**
 * Deterministic, local PII redaction rules.
 *
 * Used two ways:
 *  1. Defense-in-depth post-filter on Gemini Nano's ONLY_ON_DEVICE scrub output.
 *  2. Local fallback when the on-device model is unavailable (still never leaves the browser).
 */
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g
const EMAIL = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g
// "— Jordan Rivera", "I am Priya Natarajan", "Contact Alicia Gomez", "Neighbor Luis Herrera", "Witness: Grace Kim"
const NAME_CUE =
  /(?:(?:I am|I'm|[Mm]y name is|name is|[Cc]all|[Cc]ontact|[Rr]eported by|owner of [^,.]+,|[Nn]eighbor|[Ww]itness:?|from|by|—|-)\s+)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\b/g
// "Jordan Rivera, 407-..." (capitalized pair immediately before a phone/email)
// Runs after phone/email replacement, so it looks ahead for the placeholders.
const NAME_BEFORE_CONTACT = /\b([A-Z][a-z]+\s+[A-Z][a-z]+)(?=[,\s(]+(?:cell\s+|text\s+|at\s+)?(?:\[PHONE\]|\[EMAIL\]))/g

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
