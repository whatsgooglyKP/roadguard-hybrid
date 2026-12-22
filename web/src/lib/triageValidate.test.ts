import { describe, expect, it } from 'vitest'
import { parseJsonObject, validateClusterAdjustment, validateTriageJson, validateWorkOrderPlan } from './triageValidate'
import { decidePassability, isImpassableReport } from './passability'
import { localTriageFallback } from './localRules'

describe('validateTriageJson', () => {
  const good = {
    hazardType: 'pothole',
    severity: 4,
    summary: 'Deep pothole in the right lane.',
    confidence: 0.82,
    passable: false,
  }

  it('accepts a well-formed triage object', () => {
    const v = validateTriageJson(good)
    expect(v.ok).toBe(true)
    expect(v.value?.hazardType).toBe('pothole')
  })

  it('rejects unknown hazard types and out-of-range severity/confidence', () => {
    expect(validateTriageJson({ ...good, hazardType: 'meteor' }).ok).toBe(false)
    expect(validateTriageJson({ ...good, severity: 9 }).ok).toBe(false)
    expect(validateTriageJson({ ...good, severity: 2.5 }).ok).toBe(false)
    expect(validateTriageJson({ ...good, confidence: 1.4 }).ok).toBe(false)
    expect(validateTriageJson({ ...good, passable: 'no' }).ok).toBe(false)
    expect(validateTriageJson(null).ok).toBe(false)
  })

  it('parses fenced JSON', () => {
    const raw = parseJsonObject('```json\n{"hazardType":"debris"}\n```')
    expect(raw).toEqual({ hazardType: 'debris' })
  })
})

describe('validateClusterAdjustment / work order', () => {
  it('clamps priority adjustment to -10..+10', () => {
    expect(validateClusterAdjustment(99)).toBe(10)
    expect(validateClusterAdjustment(-40)).toBe(-10)
    expect(validateClusterAdjustment('nope')).toBe(0)
  })

  it('rejects a work-order plan with impossible crew hours', () => {
    const r = validateWorkOrderPlan({
      title: 'x',
      scopeOfWork: 'y',
      steps: ['a'],
      crew: '2',
      equipment: [],
      trafficControl: 'cones',
      estimatedCrewHours: 400,
      safetyNotes: 'ok',
    })
    expect(r.ok).toBe(false)
  })
})

describe('decidePassability', () => {
  it('marks severity 4+ impassable even if the model said passable', () => {
    const d = decidePassability({ severity: 4, hazardType: 'pothole', confidence: 0.9, modelPassable: true })
    expect(d.passable).toBe(false)
  })

  it('honors a Storm Mode ONLY_ON_DEVICE not-passable assessment on a severity 3 hazard', () => {
    const d = decidePassability({
      severity: 3,
      hazardType: 'flooding',
      confidence: 0.8,
      stormMode: true,
      stormRanOnDevice: true,
      stormPassable: false,
    })
    expect(d.passable).toBe(false)
    expect(d.reason).toMatch(/Storm Mode/)
  })

  it('flags low-confidence results for cloud review', () => {
    const d = decidePassability({ severity: 2, hazardType: 'pothole', confidence: 0.4, modelPassable: true })
    expect(d.needsCloudReview).toBe(true)
  })

  it('keeps a mild confident pothole passable', () => {
    const d = decidePassability({ severity: 2, hazardType: 'pothole', confidence: 0.9, modelPassable: true })
    expect(d.passable).toBe(true)
    expect(d.needsCloudReview).toBe(false)
  })
})

describe('isImpassableReport', () => {
  it('treats severity ≥ 4 as impassable even if passable is true (legacy docs)', () => {
    expect(isImpassableReport({ severity: 4, passable: true })).toBe(true)
  })

  it('does not treat a legacy mild report with passable=false as impassable', () => {
    expect(isImpassableReport({ severity: 2, passable: false })).toBe(false)
  })

  it('honors a new combined decision stored with passabilityReason', () => {
    expect(isImpassableReport({ severity: 3, passable: false, passabilityReason: 'Storm Mode ONLY_ON_DEVICE assessment: not passable' })).toBe(true)
  })
})

describe('localTriageFallback', () => {
  it('guesses type from the hint and stays rule_based at severity 3', () => {
    const t = localTriageFallback('big sinkhole opening')
    expect(t.hazardType).toBe('sinkhole')
    expect(t.source).toBe('rule_based')
    expect(t.confidence).toBe(0.2)
  })
})
