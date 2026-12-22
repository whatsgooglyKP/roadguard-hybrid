/**
 * RoadGuard Hybrid — region-agnostic cost & priority model.
 *
 * ⚠️ ILLUSTRATIVE PLANNING ASSUMPTIONS — NOT AGENCY DATA, NOT LEGAL ADVICE.
 * Ported from Kevin's prior Knight Hacks project (spotinsight-ai-knighthacks,
 * https://github.com/whatsgooglyKP/spotinsight-ai-knighthacks). The dollar figures
 * are round-number planning assumptions used to make ranking explainable in a demo.
 * Replace them with a real agency's unit costs before using this for decisions.
 *
 * Liability context: Florida Statutes § 768.28(5) caps tort recovery against the
 * state and its agencies/subdivisions at $200,000 per person and $300,000 per
 * incident (claims above the caps require a legislative claim bill). We use the
 * caps only as an upper bound on per-incident liability *exposure*.
 */
import { isImpassable, type HazardReport, type HazardType, type RoadClass } from './types'

export const COST_ASSUMPTIONS = {
  /** Illustrative: typical proactive repair of a reported defect. */
  proactiveRepairUsd: 4_200,
  /** Illustrative: emergency repair after failure (closure, overtime, detours, base rebuild). */
  emergencyRepairUsd: 185_000,
  /** Fla. Stat. § 768.28(5) per-person cap. */
  liabilityCapPerPersonUsd: 200_000,
  /** Fla. Stat. § 768.28(5) per-incident cap. */
  liabilityCapPerIncidentUsd: 300_000,
  label: 'Illustrative planning assumptions (ported from prior work) — not agency data or legal advice.',
} as const

/** Illustrative relative cost multipliers per hazard type (applied to the proactive baseline). */
const HAZARD_COST_MULTIPLIER: Record<HazardType, number> = {
  pothole: 0.35,
  sinkhole: 3.0,
  washout: 2.4,
  flooding: 1.2,
  downed_tree: 0.6,
  signal_outage: 0.8,
  debris: 0.25,
  other: 1.0,
}

/** Illustrative probability that an unaddressed defect escalates to an emergency within ~90 days. */
const HAZARD_ESCALATION_PROB: Record<HazardType, number> = {
  pothole: 0.04,
  sinkhole: 0.3,
  washout: 0.25,
  flooding: 0.12,
  downed_tree: 0.1,
  signal_outage: 0.15,
  debris: 0.05,
  other: 0.08,
}

/** Traffic exposure weight by road class (illustrative). */
const ROAD_EXPOSURE: Record<RoadClass, number> = {
  interstate: 1.0,
  expressway: 0.9,
  arterial: 0.75,
  collector: 0.5,
  local: 0.3,
}

export interface PriorityBreakdown {
  /** 0..100 */
  score: number
  proactiveCostUsd: number
  /** Probability-weighted emergency + liability exposure avoided by fixing now. */
  expectedAvoidedCostUsd: number
  /** expectedAvoidedCostUsd / proactiveCostUsd */
  benefitCostRatio: number
  factors: string[]
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/**
 * Score a group of nearby reports (1+). More independent reports at one spot
 * raise confidence the defect is real and increase priority.
 */
export function scoreReports(reports: Pick<HazardReport, 'hazardType' | 'severity' | 'roadClass' | 'stormMode' | 'passable' | 'passabilityReason'>[]): PriorityBreakdown {
  if (reports.length === 0) {
    return { score: 0, proactiveCostUsd: 0, expectedAvoidedCostUsd: 0, benefitCostRatio: 0, factors: [] }
  }
  const maxSeverity = Math.max(...reports.map((r) => r.severity))
  // Dominant hazard = the one on the most severe report.
  const lead = [...reports].sort((a, b) => b.severity - a.severity)[0]
  const exposure = Math.max(...reports.map((r) => ROAD_EXPOSURE[r.roadClass]))
  const impassable = reports.some((r) => isImpassable(r))
  const storm = reports.some((r) => r.stormMode)

  const severityFactor = maxSeverity / 5 // 0.2..1
  const corroboration = clamp(1 + 0.15 * (reports.length - 1), 1, 1.6)
  const escalationProb = clamp(
    HAZARD_ESCALATION_PROB[lead.hazardType] * (0.5 + severityFactor) * corroboration * (storm ? 1.25 : 1),
    0,
    0.95,
  )

  const proactiveCostUsd = Math.round(COST_ASSUMPTIONS.proactiveRepairUsd * HAZARD_COST_MULTIPLIER[lead.hazardType] * (0.6 + 0.4 * severityFactor))
  const liabilityExposure = Math.min(
    COST_ASSUMPTIONS.liabilityCapPerIncidentUsd,
    COST_ASSUMPTIONS.liabilityCapPerPersonUsd * exposure * (impassable ? 1.5 : 1),
  )
  const expectedAvoidedCostUsd = Math.round(escalationProb * (COST_ASSUMPTIONS.emergencyRepairUsd * HAZARD_COST_MULTIPLIER[lead.hazardType] / 1.5 + liabilityExposure * 0.1))
  const benefitCostRatio = proactiveCostUsd > 0 ? expectedAvoidedCostUsd / proactiveCostUsd : 0

  const raw =
    40 * severityFactor +
    20 * exposure +
    15 * clamp(benefitCostRatio / 10, 0, 1) +
    10 * (corroboration - 1) / 0.6 +
    (impassable ? 10 : 0) +
    (storm ? 5 : 0)
  const score = Math.round(clamp(raw, 0, 100))

  const factors = [
    `max severity ${maxSeverity}/5`,
    `${lead.roadClass} road exposure ×${exposure.toFixed(2)}`,
    `${reports.length} corroborating report${reports.length > 1 ? 's' : ''}`,
    `escalation probability ≈ ${(escalationProb * 100).toFixed(0)}% (illustrative)`,
    impassable ? 'reported impassable' : 'passable',
    storm ? 'captured in Storm Mode' : '',
  ].filter(Boolean)

  return { score, proactiveCostUsd, expectedAvoidedCostUsd, benefitCostRatio, factors }
}

export const formatUsd = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
