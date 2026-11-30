import { COST_ASSUMPTIONS, formatUsd } from '../shared/costModel'
import { isImpassable, type HazardCluster, type HazardReport, type InferenceSource } from '../shared/types'

export interface WorkOrderPlan {
  title: string
  scopeOfWork: string
  steps: string[]
  crew: string
  equipment: string[]
  trafficControl: string
  estimatedCrewHours: number
  safetyNotes: string
}

const csvCell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Plain Markdown — intentionally no agency names, seals, or logos. */
export function buildWorkOrderMarkdown(
  plan: WorkOrderPlan,
  cluster: HazardCluster,
  members: HazardReport[],
  source: InferenceSource,
  createdAtMs: number,
): string {
  const lines = [
    `# Work Order: ${plan.title}`,
    '',
    `- **Generated:** ${new Date(createdAtMs).toLocaleString('en-US', { timeZone: 'America/New_York' })} ET by RoadGuard Hybrid (${source === 'in_cloud' ? 'Firebase AI Logic — cloud' : source === 'on_device' ? 'on-device AI' : 'local rules'})`,
    `- **Location:** ${cluster.locationLabel} (${cluster.centroid.lat.toFixed(5)}, ${cluster.centroid.lng.toFixed(5)})`,
    `- **Hazard:** ${cluster.hazardType.replace('_', ' ')} · max severity ${cluster.maxSeverity}/5 · priority #${cluster.priorityRank} (score ${cluster.priorityScore}/100)`,
    `- **Linked reports:** ${members.map((r) => r.id).join(', ')}`,
    '',
    '## Scope of work',
    plan.scopeOfWork,
    '',
    '## Steps',
    ...plan.steps.map((s, i) => `${i + 1}. ${s}`),
    '',
    '## Crew & equipment',
    `- Crew: ${plan.crew}`,
    `- Estimated crew-hours: ${plan.estimatedCrewHours}`,
    ...plan.equipment.map((e) => `- ${e}`),
    '',
    '## Traffic control',
    plan.trafficControl,
    '',
    '## Safety notes',
    plan.safetyNotes,
    '',
    '## Planning estimate (illustrative)',
    `- Proactive repair estimate: ${formatUsd(cluster.proactiveCostUsd)}`,
    `- Probability-weighted emergency + liability exposure avoided: ${formatUsd(cluster.avoidedCostUsd)}`,
    `- _${COST_ASSUMPTIONS.label} Baselines: ${formatUsd(COST_ASSUMPTIONS.proactiveRepairUsd)} proactive vs ${formatUsd(COST_ASSUMPTIONS.emergencyRepairUsd)} emergency; Fla. Stat. § 768.28(5) caps ${formatUsd(COST_ASSUMPTIONS.liabilityCapPerPersonUsd)} per person / ${formatUsd(COST_ASSUMPTIONS.liabilityCapPerIncidentUsd)} per incident._`,
    '',
    '## Field summaries (PII removed)',
    ...members.map((r) => `- \`${r.id}\` sev ${r.severity}: ${r.summary}`),
    '',
  ]
  return lines.join('\n')
}

export function buildWorkOrderCsv(plan: WorkOrderPlan, cluster: HazardCluster, members: HazardReport[]): string {
  const header = ['work_order_title', 'cluster_id', 'priority_rank', 'priority_score', 'report_id', 'hazard_type', 'severity', 'passable', 'location', 'lat', 'lng', 'summary', 'crew', 'est_crew_hours', 'proactive_cost_usd_illustrative']
  const rows = members.map((r) =>
    [plan.title, cluster.id, cluster.priorityRank, cluster.priorityScore, r.id, r.hazardType, r.severity, isImpassable(r) ? 'no' : 'yes', `${r.locationLabel}, ${r.city}`, r.lat, r.lng, r.summary, plan.crew, plan.estimatedCrewHours, cluster.proactiveCostUsd].map(csvCell).join(','),
  )
  return [header.join(','), ...rows].join('\n') + '\n'
}

export function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
