/**
 * Guardrails for structured triage JSON (Spare Key / Panel style).
 * Rejects unknown enums and out-of-range numbers instead of trusting the model.
 */
import type { HazardType } from '../shared/types'

export const HAZARD_TYPES: readonly HazardType[] = [
  'pothole',
  'sinkhole',
  'washout',
  'flooding',
  'downed_tree',
  'signal_outage',
  'debris',
  'other',
]

export interface ValidTriage {
  hazardType: HazardType
  severity: 1 | 2 | 3 | 4 | 5
  summary: string
  confidence: number
  passable: boolean
}

export interface TriageValidation {
  ok: boolean
  value: ValidTriage | null
  errors: string[]
}

const isHazardType = (v: unknown): v is HazardType => typeof v === 'string' && (HAZARD_TYPES as readonly string[]).includes(v)

export function parseJsonObject(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim()
  return JSON.parse(cleaned) as unknown
}

export function validateTriageJson(raw: unknown): TriageValidation {
  const errors: string[] = []
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, value: null, errors: ['triage output is not a JSON object'] }
  }
  const o = raw as Record<string, unknown>

  if (!isHazardType(o.hazardType)) errors.push(`hazardType must be one of ${HAZARD_TYPES.join(', ')}`)

  const severityNum = typeof o.severity === 'number' ? o.severity : Number(o.severity)
  if (!Number.isInteger(severityNum) || severityNum < 1 || severityNum > 5) {
    errors.push('severity must be an integer from 1 to 5')
  }

  if (typeof o.summary !== 'string' || o.summary.trim().length === 0) {
    errors.push('summary must be a non-empty string')
  } else if (o.summary.length > 400) {
    errors.push('summary must be ≤ 400 characters')
  }

  const confidenceNum = typeof o.confidence === 'number' ? o.confidence : Number(o.confidence)
  if (!Number.isFinite(confidenceNum) || confidenceNum < 0 || confidenceNum > 1) {
    errors.push('confidence must be a number from 0 to 1')
  }

  if (typeof o.passable !== 'boolean') errors.push('passable must be a boolean')

  if (errors.length > 0) return { ok: false, value: null, errors }

  return {
    ok: true,
    errors: [],
    value: {
      hazardType: o.hazardType as HazardType,
      severity: severityNum as 1 | 2 | 3 | 4 | 5,
      summary: (o.summary as string).trim().slice(0, 400),
      confidence: confidenceNum,
      passable: o.passable as boolean,
    },
  }
}

export function validateClusterAdjustment(n: unknown): number {
  const v = typeof n === 'number' ? n : Number(n)
  if (!Number.isFinite(v)) return 0
  return Math.max(-10, Math.min(10, Math.round(v)))
}

export function validateWorkOrderPlan(raw: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['work order output is not a JSON object'] }
  }
  const o = raw as Record<string, unknown>
  if (typeof o.title !== 'string' || !o.title.trim()) errors.push('title required')
  if (typeof o.scopeOfWork !== 'string' || !o.scopeOfWork.trim()) errors.push('scopeOfWork required')
  if (!Array.isArray(o.steps) || o.steps.some((s) => typeof s !== 'string')) errors.push('steps must be a string array')
  if (typeof o.crew !== 'string' || !o.crew.trim()) errors.push('crew required')
  if (!Array.isArray(o.equipment) || o.equipment.some((s) => typeof s !== 'string')) errors.push('equipment must be a string array')
  if (typeof o.trafficControl !== 'string') errors.push('trafficControl required')
  if (typeof o.estimatedCrewHours !== 'number' || !Number.isFinite(o.estimatedCrewHours) || o.estimatedCrewHours < 0 || o.estimatedCrewHours > 80) {
    errors.push('estimatedCrewHours must be a number from 0 to 80')
  }
  if (typeof o.safetyNotes !== 'string') errors.push('safetyNotes required')
  return { ok: errors.length === 0, errors }
}
