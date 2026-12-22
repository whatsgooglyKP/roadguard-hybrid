import { describe, expect, it } from 'vitest'
import { hintFromNote, redactPiiLocally, stillHasContactPii } from './pii'
import { SEED_REPORTS } from '../shared/seedReports'

describe('redactPiiLocally', () => {
  it('replaces emails with [EMAIL]', () => {
    const { text, removed } = redactPiiLocally('Low light. — Marcus Bell (marcus.bell.demo@example.com)')
    expect(text).toContain('[EMAIL]')
    expect(text).not.toContain('marcus.bell.demo@example.com')
    expect(removed).toBeGreaterThan(0)
  })

  it('replaces US phone numbers with [PHONE]', () => {
    const { text } = redactPiiLocally('Call me back — Jordan Rivera, 407-555-0142.')
    expect(text).toContain('[PHONE]')
    expect(text).not.toContain('407-555-0142')
  })

  it('strips a cued personal name', () => {
    const { text } = redactPiiLocally('I am Priya Natarajan, text 321-555-0187 if you need photos.')
    expect(text).toContain('[NAME]')
    expect(text).not.toContain('Priya Natarajan')
  })

  it('strips a capitalized name immediately before a phone placeholder', () => {
    const { text } = redactPiiLocally('Turn lane is rough. Chris Walker 407-555-0171.')
    expect(text).toContain('[NAME]')
    expect(text).toContain('[PHONE]')
    expect(text).not.toContain('Chris Walker')
  })

  it('replaces a house-number street address with [ADDRESS]', () => {
    const { text } = redactPiiLocally('The hole is in front of 418 Oak Street after the rain.')
    expect(text).toContain('[ADDRESS]')
    expect(text).not.toContain('418 Oak Street')
  })

  it('leaves a note with no PII unchanged', () => {
    const note = 'Bus stop splash zone when it rains.'
    expect(redactPiiLocally(note)).toEqual({ text: note, removed: 0 })
  })

  it('redacts every seed note that contains a 555 phone or demo email', () => {
    for (const r of SEED_REPORTS) {
      const { text } = redactPiiLocally(r.residentNote)
      expect(stillHasContactPii(text), r.id).toBe(false)
    }
  })
})

describe('stillHasContactPii', () => {
  it('detects leftover phones and emails', () => {
    expect(stillHasContactPii('call 407-555-0100')).toBe(true)
    expect(stillHasContactPii('mail a@example.com')).toBe(true)
    expect(stillHasContactPii('call [PHONE]')).toBe(false)
  })
})

describe('hintFromNote', () => {
  it('drops names, phones, and emails from the model hint', () => {
    const hint = hintFromNote('Deep pothole, right lane. Call me back — Sam Carter, 407-555-0100.')
    expect(hint.toLowerCase()).toContain('pothole')
    expect(hint).not.toMatch(/Sam Carter/i)
    expect(hint).not.toContain('407-555-0100')
    expect(hint).not.toContain('[NAME]')
    expect(hint).not.toContain('[PHONE]')
  })
})
