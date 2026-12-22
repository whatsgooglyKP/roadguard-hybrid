import { describe, expect, it } from 'vitest'
import { COST_ASSUMPTIONS, scoreReports } from './costModel'

const base = {
  hazardType: 'pothole' as const,
  severity: 3 as const,
  roadClass: 'local' as const,
  stormMode: false,
  passable: true,
}

describe('scoreReports', () => {
  it('returns zeros for an empty group', () => {
    expect(scoreReports([])).toEqual({
      score: 0,
      proactiveCostUsd: 0,
      expectedAvoidedCostUsd: 0,
      benefitCostRatio: 0,
      factors: [],
    })
  })

  it('scores a severe interstate sinkhole higher than a mild local pothole', () => {
    const mild = scoreReports([base])
    const severe = scoreReports([
      { hazardType: 'sinkhole', severity: 5, roadClass: 'interstate', stormMode: true, passable: false },
    ])
    expect(severe.score).toBeGreaterThan(mild.score)
    expect(severe.proactiveCostUsd).toBeGreaterThan(mild.proactiveCostUsd)
  })

  it('raises score when corroborating reports share a spot', () => {
    const one = scoreReports([base])
    const three = scoreReports([base, { ...base, severity: 3 }, { ...base, severity: 2 }])
    expect(three.score).toBeGreaterThan(one.score)
    expect(three.factors.some((f) => f.includes('3 corroborating'))).toBe(true)
  })

  it('adds impassable and Storm Mode factors', () => {
    const scored = scoreReports([{ ...base, severity: 4, passable: false, stormMode: true }])
    expect(scored.factors).toContain('reported impassable')
    expect(scored.factors).toContain('captured in Storm Mode')
  })

  it('keeps the score inside 0..100 and uses the documented cost baselines', () => {
    const scored = scoreReports([{ hazardType: 'sinkhole', severity: 5, roadClass: 'interstate', stormMode: true, passable: false }])
    expect(scored.score).toBeGreaterThanOrEqual(0)
    expect(scored.score).toBeLessThanOrEqual(100)
    expect(COST_ASSUMPTIONS.proactiveRepairUsd).toBe(4200)
    expect(COST_ASSUMPTIONS.emergencyRepairUsd).toBe(185000)
  })
})
