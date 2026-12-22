/** Deterministic triage fallback used when no model is available. */
import type { HazardType } from '../shared/types'
import { HAZARD_TYPES } from './triageValidate'

export function guessTypeFromHint(hint: string | null | undefined): HazardType {
  const h = (hint ?? '').toLowerCase()
  if (h.includes('sinkhole') || h.includes('depression')) return 'sinkhole'
  if (h.includes('flood') || h.includes('water')) return 'flooding'
  if (h.includes('tree') || h.includes('limb')) return 'downed_tree'
  if (h.includes('signal') || h.includes('light')) return 'signal_outage'
  if (h.includes('washout') || h.includes('erosion')) return 'washout'
  if (h.includes('pothole')) return 'pothole'
  if (h.includes('debris')) return 'debris'
  return 'other'
}

export function localTriageFallback(hint: string | null | undefined): {
  hazardType: HazardType
  severity: 3
  summary: string
  confidence: number
  passable: boolean
  source: 'rule_based'
} {
  const hazardType = guessTypeFromHint(hint)
  return {
    hazardType: HAZARD_TYPES.includes(hazardType) ? hazardType : 'other',
    severity: 3,
    summary: 'Hazard photo captured offline; AI triage pending.',
    confidence: 0.2,
    passable: true,
    source: 'rule_based',
  }
}
