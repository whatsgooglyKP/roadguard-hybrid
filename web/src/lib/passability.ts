/**
 * Combined passability decision. Severity ≥ 4 remains a hard safety floor so
 * older Firestore docs stay correct, and Storm Mode / model / hazard-type
 * rules can mark a milder report impassable when the lane is actually unsafe.
 */
import type { HazardType } from '../shared/types'

export const LOW_CONFIDENCE_REVIEW = 0.6

const STORM_BLOCKING: ReadonlySet<string> = new Set(['sinkhole', 'washout', 'flooding', 'downed_tree', 'debris'])

export interface PassabilityInput {
  severity: number
  hazardType: HazardType | string
  confidence: number
  stormMode?: boolean
  /** Model-reported passable flag from photo triage, if the JSON included one. */
  modelPassable?: boolean | null
  /** Storm Mode ONLY_ON_DEVICE assessment. */
  stormPassable?: boolean | null
  stormRanOnDevice?: boolean
}

export interface PassabilityDecision {
  passable: boolean
  reason: string
  needsCloudReview: boolean
}

export function decidePassability(input: PassabilityInput): PassabilityDecision {
  const reasons: string[] = []
  let passable = true

  if (input.severity >= 5) {
    passable = false
    reasons.push('severity 5 deterministic rule: road unsafe or closed')
  } else if (input.severity >= 4) {
    passable = false
    reasons.push('severity 4 deterministic rule: lane unsafe')
  }

  if (input.stormMode && STORM_BLOCKING.has(input.hazardType) && input.severity >= 3) {
    passable = false
    reasons.push(`${input.hazardType} severity ${input.severity} in Storm Mode`)
  }

  if (input.stormRanOnDevice && input.stormPassable === false) {
    passable = false
    reasons.push('Storm Mode ONLY_ON_DEVICE assessment: not passable')
  }

  if (input.modelPassable === false && input.confidence >= LOW_CONFIDENCE_REVIEW && input.severity >= 3) {
    passable = false
    reasons.push('triage model marked the lane unsafe at sufficient confidence')
  }

  const needsCloudReview =
    input.confidence < LOW_CONFIDENCE_REVIEW || Boolean(input.stormMode && input.stormRanOnDevice === false)

  if (passable) reasons.push('no blocking severity, Storm Mode, or high-confidence model rule')

  return { passable, reason: reasons.join('; '), needsCloudReview }
}

/**
 * Display / ranking helper.
 * - severity ≥ 4 is always impassable (covers older docs whose `passable` flag was wrong).
 * - newer docs also store `passabilityReason`; honor `passable === false` only then,
 *   so historical mild reports with a defaulted false flag stay passable.
 */
export function isImpassableReport(r: { severity: number; passable?: boolean; passabilityReason?: string | null }): boolean {
  if (r.severity >= 4) return true
  return Boolean(r.passabilityReason) && r.passable === false
}
