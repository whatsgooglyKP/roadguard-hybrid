/**
 * RoadGuard Hybrid — Firebase AI Logic routing for the Chrome desktop dashboard.
 *
 * Every model call goes through the official `firebase/ai` SDK (v13.4.0 verified):
 *   getGenerativeModel(ai, { mode: InferenceMode.X, inCloudParams, onDeviceParams })
 *
 * Routing table (also in README.md):
 *   scrubPiiOnDevice        ONLY_ON_DEVICE    raw resident notes must never leave the machine
 *   summarizeReportHybrid   PREFER_ON_DEVICE  fast + free locally, cloud fallback on other browsers
 *   clusterAndRankInCloud   ONLY_IN_CLOUD     multi-report reasoning, bigger context than Nano's budget
 *   generateWorkOrderInCloud ONLY_IN_CLOUD    long structured output (> Nano's ~256-token sweet spot)
 *   (PREFER_IN_CLOUD is used by the Android app's Spanish translation fallback path — see README.)
 *
 * Demo Mode (no Firebase config): each function returns a deterministic local
 * result tagged `rule_based`, so the dashboard is still fully clickable.
 */
import {
  getGenerativeModel,
  InferenceMode,
  Schema,
  type GenerationConfig,
  type GenerativeModel,
  type HybridParams,
} from 'firebase/ai'
import { firebase, DEFAULT_CLOUD_MODEL } from './firebase'
import { centroid, preGroupByDistance } from './geo'
import { redactPiiLocally, stillHasContactPii } from './pii'
import { scoreReports } from '../shared/costModel'
import { isImpassable, type HazardCluster, type HazardReport, type HazardType, type InferenceSource, type NanoStatus, type WorkOrder } from '../shared/types'
import { buildWorkOrderCsv, buildWorkOrderMarkdown, type WorkOrderPlan } from './workOrderFormat'
import { destinationForSource, recordOutbound } from './outboundLog'
import { parseJsonObject, validateClusterAdjustment, validateWorkOrderPlan } from './triageValidate'

// ─────────────────────────────────────────────────────────────────────────────
// Model factory
// ─────────────────────────────────────────────────────────────────────────────

let cloudModelName = DEFAULT_CLOUD_MODEL
let cloudEnabled = true

/** Called after Remote Config loads (`cloud_model_name`, `cloud_enabled`). */
export function configureCloud(opts: { modelName: string; enabled: boolean }) {
  cloudModelName = opts.modelName || DEFAULT_CLOUD_MODEL
  cloudEnabled = opts.enabled
}

/** Nano on Chrome desktop is validated for English; declare it explicitly. */
const EN_TEXT_IO = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
}

function model(
  mode: HybridParams['mode'],
  opts: {
    systemInstruction?: string
    generationConfig?: GenerationConfig
    /** JSON Schema for Chrome's Prompt API structured output (on-device). */
    responseConstraint?: object
  } = {},
): GenerativeModel {
  if (!firebase) throw new Error('Firebase is not configured')
  const params: HybridParams = {
    mode,
    inCloudParams: {
      model: cloudModelName,
      systemInstruction: opts.systemInstruction,
      generationConfig: opts.generationConfig,
    },
    onDeviceParams: {
      createOptions: {
        ...EN_TEXT_IO,
        initialPrompts: opts.systemInstruction ? [{ role: 'system', content: [{ type: 'text', value: opts.systemInstruction }] }] : undefined,
      },
      promptOptions: opts.responseConstraint ? { responseConstraint: opts.responseConstraint } : undefined,
    },
  }
  return getGenerativeModel(firebase.ai, params)
}

/** Short, user-facing reason a cloud call failed (App Check, quota, network...). */
function cloudFailureNote(what: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  const hint = /app.?check|403|permission|forbidden|token/i.test(msg)
    ? 'App Check rejected the request (no reCAPTCHA key on this host).'
    : /network|fetch|offline|failed to fetch/i.test(msg)
      ? 'No network.'
      : 'Cloud AI unavailable.'
  return `${hint} ${what} fell back to local rules (badged “Local rules”).`
}

function assertCloudAllowed() {
  if (!cloudEnabled) throw new Error('Cloud AI is disabled by Remote Config (cloud_enabled=false).')
}

const asSource = (s: string | undefined, fallback: InferenceSource): InferenceSource =>
  s === 'on_device' || s === 'in_cloud' ? s : fallback

function parseJson<T>(text: string): T {
  return parseJsonObject(text) as T
}

async function timed<T>(fn: () => Promise<T>): Promise<{ value: T; latencyMs: number }> {
  const t0 = performance.now()
  const value = await fn()
  return { value, latencyMs: Math.round(performance.now() - t0) }
}

// ─────────────────────────────────────────────────────────────────────────────
// Chrome built-in AI (Gemini Nano via the Prompt API)
// ─────────────────────────────────────────────────────────────────────────────

type LanguageModelAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available'
interface LanguageModelStatic {
  availability(options?: object): Promise<LanguageModelAvailability>
}

function getLanguageModelGlobal(): LanguageModelStatic | null {
  const lm = (globalThis as unknown as { LanguageModel?: LanguageModelStatic }).LanguageModel
  return lm ?? null
}

/** Non-intrusive check (safe to call on page load — does NOT trigger a download). */
export async function checkChromeNano(): Promise<NanoStatus> {
  const lm = getLanguageModelGlobal()
  if (!lm) return 'unsupported'
  try {
    const a = await lm.availability(EN_TEXT_IO)
    if (a === 'available') return 'ready'
    if (a === 'downloadable') return 'downloadable'
    if (a === 'downloading') return 'downloading'
    return 'unsupported'
  } catch {
    return 'error'
  }
}

/**
 * Must be triggered by a user gesture (button click): Chrome only allows the
 * Prompt API to start a model download after user activation.
 * Uses the SDK's `GenerativeModel.initializeDeviceModel()`.
 */
export async function initializeChromeNano(onProgress?: (fraction: number) => void): Promise<NanoStatus> {
  if (!getLanguageModelGlobal()) return 'unsupported'
  if (!firebase) {
    // Without Firebase we can still report availability, but cannot run the SDK.
    return checkChromeNano()
  }
  const m = model(InferenceMode.PREFER_ON_DEVICE)
  await m.initializeDeviceModel((p) => onProgress?.(p))
  return checkChromeNano()
}

// ─────────────────────────────────────────────────────────────────────────────
// 1) PII scrub — ONLY_ON_DEVICE
// ─────────────────────────────────────────────────────────────────────────────

const SCRUB_SYSTEM = `You redact personal information from short road-hazard notes written by residents.
Replace every person's name with [NAME], every phone number with [PHONE], every email with [EMAIL], and every street address with a house number with [ADDRESS].
Keep everything else (the hazard description, landmarks, times) exactly as written.
Return only the rewritten note, nothing else.`

export interface ScrubResult {
  text: string
  source: InferenceSource
  latencyMs: number
  note?: string
}

export async function scrubPiiOnDevice(note: string): Promise<ScrubResult> {
  if (!firebase) {
    const t0 = performance.now()
    const text = redactPiiLocally(note).text
    const latencyMs = Math.round(performance.now() - t0)
    recordOutbound({
      feature: 'PII scrub',
      destination: 'local_only',
      source: 'rule_based',
      latencyMs,
      fields: ['residentNote'],
      payload: { stored: 'scrubbed locally', leftDevice: false },
      note: 'Demo Mode: raw note never left the browser.',
    })
    return { text, source: 'rule_based', latencyMs, note: 'Demo Mode: local redaction rules (no data left the browser).' }
  }
  try {
    const m = model(InferenceMode.ONLY_ON_DEVICE, { systemInstruction: SCRUB_SYSTEM })
    const { value: result, latencyMs } = await timed(() => m.generateContent(`Note: ${note}`))
    let text = result.response.text().trim()
    // Defense in depth: Nano is small — run deterministic rules on its output too.
    if (stillHasContactPii(text)) text = redactPiiLocally(text).text
    const source = asSource(result.response.inferenceSource, 'on_device')
    recordOutbound({
      feature: 'PII scrub',
      destination: 'on_device',
      source,
      latencyMs,
      fields: ['residentNote'],
      payload: { mode: 'ONLY_ON_DEVICE', leftCloud: false, outputChars: text.length },
      note: 'Raw note stayed on this machine (ONLY_ON_DEVICE).',
    })
    return { text, source, latencyMs }
  } catch (err) {
    // ONLY_ON_DEVICE throws when Nano isn't available. Never fall back to cloud for raw PII.
    console.warn('[RoadGuard] On-device scrub unavailable, using local rules', err)
    const t0 = performance.now()
    const text = redactPiiLocally(note).text
    const latencyMs = Math.round(performance.now() - t0)
    recordOutbound({
      feature: 'PII scrub',
      destination: 'local_only',
      source: 'rule_based',
      latencyMs,
      fields: ['residentNote'],
      payload: { leftCloud: false },
      note: 'Nano unavailable; local rules ran. Raw note was NOT sent to the cloud.',
    })
    return {
      text,
      source: 'rule_based',
      latencyMs,
      note: 'Gemini Nano unavailable — used local redaction rules instead. Raw note was NOT sent to the cloud.',
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2) Per-report summary — PREFER_ON_DEVICE
// ─────────────────────────────────────────────────────────────────────────────

export interface SummaryResult {
  text: string
  source: InferenceSource
  latencyMs: number
  /** Set when a cloud/on-device call failed and local rules were used instead. */
  note?: string
}

export async function summarizeReportHybrid(report: HazardReport): Promise<SummaryResult> {
  // Only scrubbed / redacted text is ever included (PREFER_ON_DEVICE can fall back to cloud).
  const safeNote = report.scrubbedNote ?? redactPiiLocally(report.residentNote).text
  const facts = [
    `Hazard: ${report.hazardType.replace('_', ' ')}`,
    `Severity: ${report.severity}/5`,
    `Passable by car: ${isImpassable(report) ? 'no' : 'yes'}`,
    `Location: ${report.locationLabel}, ${report.city}`,
    `Field triage: ${report.summary}`,
    `Resident note (redacted): ${safeNote}`,
  ].join('\n')
  const outboundFields = ['hazardType', 'severity', 'passable', 'locationLabel', 'city', 'summary', 'scrubbedNote']

  const localSummary = (latencyMs: number): SummaryResult => ({
    text: `${report.severity >= 4 ? 'URGENT — ' : ''}${report.summary} ${isImpassable(report) ? 'Treat as impassable.' : 'Passable with caution.'}`,
    source: 'rule_based',
    latencyMs,
  })
  if (!firebase) {
    const t0 = performance.now()
    const res = localSummary(Math.round(performance.now() - t0))
    recordOutbound({
      feature: 'Dispatch summary',
      destination: 'local_only',
      source: 'rule_based',
      latencyMs: res.latencyMs,
      fields: outboundFields,
      payload: { facts },
    })
    return res
  }
  try {
  const m = model(InferenceMode.PREFER_ON_DEVICE, {
    systemInstruction:
      'You write one-sentence (max 30 words) dispatch summaries of road hazards for a county operations desk. Lead with the action needed. No names or contact details.',
    generationConfig: { maxOutputTokens: 120, temperature: 0.2 },
  })
  const { value: result, latencyMs } = await timed(() => m.generateContent(facts))
  const source = asSource(result.response.inferenceSource, 'in_cloud')
  recordOutbound({
    feature: 'Dispatch summary',
    destination: destinationForSource(source),
    source,
    latencyMs,
    fields: outboundFields,
    payload: { facts, rawResidentNoteIncluded: false },
  })
  return { text: result.response.text().trim(), source, latencyMs }
  } catch (err) {
    console.warn('[RoadGuard] Hybrid summarize failed, using local rules', err)
    const t0 = performance.now()
    const res = { ...localSummary(Math.round(performance.now() - t0)), note: cloudFailureNote('Summarize', err) }
    recordOutbound({
      feature: 'Dispatch summary',
      destination: 'local_only',
      source: 'rule_based',
      latencyMs: res.latencyMs,
      fields: outboundFields,
      payload: { facts },
      note: res.note,
    })
    return res
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3) Cluster + rank — ONLY_IN_CLOUD (after local Haversine pre-grouping)
// ─────────────────────────────────────────────────────────────────────────────

const HAZARD_TYPES: HazardType[] = ['pothole', 'sinkhole', 'washout', 'flooding', 'downed_tree', 'signal_outage', 'debris', 'other']

const clusterSchema = Schema.object({
  properties: {
    clusters: Schema.array({
      items: Schema.object({
        properties: {
          reportIds: Schema.array({ items: Schema.string() }),
          hazardType: Schema.enumString({ enum: HAZARD_TYPES }),
          mergedSummary: Schema.string({ description: 'One sentence, max 30 words, no names or contact info.' }),
          rationale: Schema.string({ description: 'Why these reports are (or are not) the same defect, and priority reasoning. Max 40 words.' }),
          priorityAdjustment: Schema.integer({ description: 'Adjust the provided local score by -10..+10 based on safety context.' }),
        },
      }),
    }),
  },
})

interface CloudClusterOut {
  clusters: {
    reportIds: string[]
    hazardType: HazardType
    mergedSummary: string
    rationale: string
    priorityAdjustment: number
  }[]
}

function buildCluster(
  members: HazardReport[],
  extra: { mergedSummary?: string; rationale?: string; hazardType?: HazardType; adjustment?: number; source: InferenceSource },
): HazardCluster {
  const score = scoreReports(members)
  const lead = [...members].sort((a, b) => b.severity - a.severity)[0]
  const adj = Math.max(-10, Math.min(10, Math.round(extra.adjustment ?? 0)))
  return {
    id: `cl-${lead.id}-${members.length}`,
    regionId: lead.regionId,
    reportIds: members.map((r) => r.id),
    centroid: centroid(members),
    locationLabel: `${lead.locationLabel}, ${lead.city}`,
    hazardType: extra.hazardType ?? lead.hazardType,
    maxSeverity: Math.max(...members.map((r) => r.severity)),
    priorityScore: Math.max(0, Math.min(100, score.score + adj)),
    priorityRank: 0,
    mergedSummary: extra.mergedSummary ?? lead.summary,
    rationale: extra.rationale ?? score.factors.join('; '),
    proactiveCostUsd: score.proactiveCostUsd,
    avoidedCostUsd: score.expectedAvoidedCostUsd,
    source: extra.source,
    createdAtMs: Date.now(),
  }
}

function rank(clusters: HazardCluster[]): HazardCluster[] {
  return [...clusters]
    .sort((a, b) => b.priorityScore - a.priorityScore || b.maxSeverity - a.maxSeverity)
    .map((c, i) => ({ ...c, priorityRank: i + 1 }))
}

export interface ClusterResult {
  clusters: HazardCluster[]
  source: InferenceSource
  preGroupCount: number
  latencyMs: number
  note?: string
}

export async function clusterAndRankInCloud(reports: HazardReport[], radiusMeters = 250): Promise<ClusterResult> {
  const open = reports.filter((r) => r.status !== 'repaired')
  const groups = preGroupByDistance(open, radiusMeters)

  if (!firebase) {
    const t0 = performance.now()
    const clusters = groups.map((g) => buildCluster(g, { source: 'rule_based' }))
    const latencyMs = Math.round(performance.now() - t0)
    recordOutbound({
      feature: 'Cluster & rank',
      destination: 'local_only',
      source: 'rule_based',
      latencyMs,
      fields: ['id', 'hazardType', 'severity', 'lat', 'lng'],
      payload: { preGroupCount: groups.length, leftCloud: false },
    })
    return { clusters: rank(clusters), source: 'rule_based', preGroupCount: groups.length, latencyMs }
  }
  try {
  assertCloudAllowed()

  // Compact, PII-free payload: ids, type, severity, scrubbed summary, local score.
  const payload = groups.map((g, gi) => ({
    group: gi,
    localScore: scoreReports(g).score,
    reports: g.map((r) => ({
      id: r.id,
      type: r.hazardType,
      severity: r.severity,
      passable: !isImpassable(r),
      road: r.roadClass,
      where: `${r.locationLabel}, ${r.city}`,
      summary: r.summary,
      note: r.scrubbedNote ?? redactPiiLocally(r.residentNote).text,
    })),
  }))

  const m = model(InferenceMode.ONLY_IN_CLOUD, {
    systemInstruction:
      'You are a road-maintenance triage analyst. Reports were pre-grouped by distance (≤250 m). Within each group, merge reports that describe the SAME physical defect into one cluster; split reports that are different defects. Every input report id must appear in exactly one output cluster. Never invent ids. Never include personal information.',
    generationConfig: { responseMimeType: 'application/json', responseSchema: clusterSchema, temperature: 0.1 },
  })
  const { value: result, latencyMs } = await timed(() => m.generateContent(JSON.stringify({ groups: payload })))
  const out = parseJson<CloudClusterOut>(result.response.text())
  if (!out || !Array.isArray(out.clusters)) throw new Error('cluster JSON failed guardrails: missing clusters array')

  // Validate: only known ids, each used once; anything missing becomes a singleton.
  const byId = new Map(open.map((r) => [r.id, r]))
  const used = new Set<string>()
  const clusters: HazardCluster[] = []
  for (const c of out.clusters ?? []) {
    const members = (c.reportIds ?? []).filter((id) => byId.has(id) && !used.has(id)).map((id) => byId.get(id)!)
    if (members.length === 0) continue
    members.forEach((r) => used.add(r.id))
    clusters.push(
      buildCluster(members, {
        mergedSummary: c.mergedSummary,
        rationale: c.rationale,
        hazardType: HAZARD_TYPES.includes(c.hazardType) ? c.hazardType : undefined,
        adjustment: validateClusterAdjustment(c.priorityAdjustment),
        source: 'in_cloud',
      }),
    )
  }
  for (const r of open) if (!used.has(r.id)) clusters.push(buildCluster([r], { source: 'rule_based' }))

  const source = asSource(result.response.inferenceSource, 'in_cloud')
  recordOutbound({
    feature: 'Cluster & rank',
    destination: 'in_cloud',
    source,
    latencyMs,
    fields: ['id', 'type', 'severity', 'passable', 'road', 'where', 'summary', 'scrubbedNote'],
    payload: { groups: payload, rawResidentNoteIncluded: false },
  })
  return { clusters: rank(clusters), source, preGroupCount: groups.length, latencyMs }
  } catch (err) {
    // Graceful degradation: local Haversine grouping + deterministic scoring.
    console.warn('[RoadGuard] Cloud cluster/rank failed, using local rules', err)
    const t0 = performance.now()
    const clusters = groups.map((g) => buildCluster(g, { source: 'rule_based' }))
    const latencyMs = Math.round(performance.now() - t0)
    const note = cloudFailureNote('Cluster & Rank', err)
    recordOutbound({
      feature: 'Cluster & rank',
      destination: 'local_only',
      source: 'rule_based',
      latencyMs,
      fields: ['id', 'hazardType', 'severity'],
      payload: { fallback: true },
      note,
    })
    return { clusters: rank(clusters), source: 'rule_based', preGroupCount: groups.length, latencyMs, note }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4) Work order — ONLY_IN_CLOUD (plain Markdown/CSV, no agency logos)
// ─────────────────────────────────────────────────────────────────────────────

const workOrderSchema = Schema.object({
  properties: {
    title: Schema.string(),
    scopeOfWork: Schema.string({ description: '2-3 sentences.' }),
    steps: Schema.array({ items: Schema.string() }),
    crew: Schema.string({ description: 'e.g. "2-person patch crew".' }),
    equipment: Schema.array({ items: Schema.string() }),
    trafficControl: Schema.string(),
    estimatedCrewHours: Schema.number(),
    safetyNotes: Schema.string(),
  },
})

function localPlan(cluster: HazardCluster): WorkOrderPlan {
  const t = cluster.hazardType.replace('_', ' ')
  return {
    title: `Repair ${t} — ${cluster.locationLabel}`,
    scopeOfWork: `Inspect and repair the reported ${t} at ${cluster.locationLabel}. ${cluster.mergedSummary}`,
    steps: ['Set up traffic control per standard MUTCD layout', 'Inspect and measure defect; photograph before', 'Perform repair appropriate to defect type', 'Clean up, photograph after, reopen lane', 'Mark repaired in RoadGuard to notify reporters'],
    crew: cluster.maxSeverity >= 4 ? '3-person crew + supervisor' : '2-person crew',
    equipment: ['Truck with arrow board', 'Cones / barricades', 'Hand tools', cluster.hazardType === 'pothole' ? 'Hot/cold patch material + plate compactor' : 'Materials per inspection'],
    trafficControl: cluster.maxSeverity >= 4 ? 'Lane closure with flaggers' : 'Shoulder work zone',
    estimatedCrewHours: cluster.maxSeverity >= 4 ? 8 : 3,
    safetyNotes: 'Verify utilities before excavation. Reassess if depression is growing (possible sinkhole).',
  }
}

export interface WorkOrderResult {
  workOrder: WorkOrder
  source: InferenceSource
  latencyMs: number
  note?: string
}

export async function generateWorkOrderInCloud(cluster: HazardCluster, members: HazardReport[]): Promise<WorkOrderResult> {
  let plan: WorkOrderPlan
  let source: InferenceSource
  let note: string | undefined
  let latencyMs = 0
  const outboundPayload = {
    location: cluster.locationLabel,
    hazardType: cluster.hazardType,
    maxSeverity: cluster.maxSeverity,
    summary: cluster.mergedSummary,
    rationale: cluster.rationale,
    reportCount: members.length,
    impassable: members.some((r) => isImpassable(r)),
    fieldSummaries: members.map((r) => r.summary),
  }
  if (!firebase) {
    const t0 = performance.now()
    plan = localPlan(cluster)
    source = 'rule_based'
    latencyMs = Math.round(performance.now() - t0)
  } else {
    try {
    assertCloudAllowed()
    const m = model(InferenceMode.ONLY_IN_CLOUD, {
      systemInstruction:
        'You draft concise, practical road-repair work orders for a generic public-works crew. Do not reference or imply any specific government agency, seal, or logo. Do not include personal information. Costs are provided separately — do not invent dollar amounts.',
      generationConfig: { responseMimeType: 'application/json', responseSchema: workOrderSchema, temperature: 0.3 },
    })
    const timedResult = await timed(() => m.generateContent(JSON.stringify(outboundPayload)))
    latencyMs = timedResult.latencyMs
    const parsed = parseJson<WorkOrderPlan>(timedResult.value.response.text())
    const guard = validateWorkOrderPlan(parsed)
    if (!guard.ok) throw new Error(`work order JSON failed guardrails: ${guard.errors.join('; ')}`)
    plan = parsed
    source = asSource(timedResult.value.response.inferenceSource, 'in_cloud')
    } catch (err) {
      console.warn('[RoadGuard] Cloud work order failed, using local template', err)
      const t0 = performance.now()
      plan = localPlan(cluster)
      source = 'rule_based'
      latencyMs = Math.round(performance.now() - t0)
      note = cloudFailureNote('Work order', err)
    }
  }
  recordOutbound({
    feature: 'Work order',
    destination: destinationForSource(source),
    source,
    latencyMs,
    fields: Object.keys(outboundPayload),
    payload: { ...outboundPayload, rawResidentNoteIncluded: false },
    note,
  })
  const createdAtMs = Date.now()
  const workOrder: WorkOrder = {
    id: `wo-${cluster.id}-${createdAtMs}`,
    clusterId: cluster.id,
    regionId: cluster.regionId,
    title: plan.title,
    markdown: buildWorkOrderMarkdown(plan, cluster, members, source, createdAtMs),
    csv: buildWorkOrderCsv(plan, cluster, members),
    status: 'open',
    source,
    createdAtMs,
  }
  return { workOrder, source, latencyMs, note }
}
