import { describe, expect, it } from 'vitest'
import { buildWorkOrderCsv, buildWorkOrderMarkdown, type WorkOrderPlan } from './workOrderFormat'
import type { HazardCluster, HazardReport } from '../shared/types'

const plan: WorkOrderPlan = {
  title: 'Repair pothole — I-4 EB',
  scopeOfWork: 'Patch the right-lane pothole.',
  steps: ['Set cones', 'Patch, compact'],
  crew: '2-person crew',
  equipment: ['Truck', 'Patch material'],
  trafficControl: 'Lane closure',
  estimatedCrewHours: 3,
  safetyNotes: 'Watch traffic.',
}

const cluster: HazardCluster = {
  id: 'cl-1',
  regionId: 'central-florida',
  reportIds: ['demo-001'],
  centroid: { lat: 28.5641, lng: -81.3742 },
  locationLabel: 'I-4 EB near Ivanhoe Blvd exit, Orlando',
  hazardType: 'pothole',
  maxSeverity: 4,
  priorityScore: 80,
  priorityRank: 1,
  mergedSummary: 'Deep pothole in right lane.',
  rationale: 'severity',
  proactiveCostUsd: 2000,
  avoidedCostUsd: 9000,
  source: 'rule_based',
  createdAtMs: 1,
}

const member = {
  id: 'demo-001',
  hazardType: 'pothole',
  severity: 4,
  passable: false,
  locationLabel: 'I-4 EB near Ivanhoe Blvd exit',
  city: 'Orlando',
  lat: 28.5641,
  lng: -81.3742,
  summary: 'Deep pothole, needs "quoted" note, and a comma',
} as HazardReport

describe('buildWorkOrderMarkdown', () => {
  it('includes title, location, steps, and illustrative cost language with no agency branding', () => {
    const md = buildWorkOrderMarkdown(plan, cluster, [member], 'in_cloud', Date.UTC(2026, 10, 28, 17, 0, 0))
    expect(md).toContain('# Work Order: Repair pothole — I-4 EB')
    expect(md).toContain('Firebase AI Logic — cloud')
    expect(md).toContain('1. Set cones')
    expect(md).toContain('demo-001')
    expect(md).toContain('illustrative')
    expect(md.toLowerCase()).not.toContain('fdot')
  })
})

describe('buildWorkOrderCsv', () => {
  it('emits a header and escapes commas/quotes in summaries', () => {
    const csv = buildWorkOrderCsv(plan, cluster, [member])
    const [header, row] = csv.trim().split('\n')
    expect(header.split(',')[0]).toBe('work_order_title')
    expect(row).toContain('demo-001')
    expect(row).toContain('"Deep pothole, needs ""quoted"" note, and a comma"')
    expect(csv.endsWith('\n')).toBe(true)
  })
})
