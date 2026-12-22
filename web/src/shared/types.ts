/**
 * RoadGuard Hybrid — shared Firestore document schema.
 *
 * This file is the single source of truth for the data contract between the
 * Android Field App (android/app/src/main/java/.../data/HazardReport.kt) and the
 * Chrome Desktop County Ops Dashboard. Keep both in sync.
 *
 * Conventions (chosen so Kotlin data classes map 1:1 with no custom converters):
 *  - All timestamps are epoch milliseconds (number / Kotlin Long), client clock.
 *  - Enums are lowercase snake_case strings.
 *  - Optional fields are `null` (never `undefined`) when written to Firestore.
 *
 * Collections:
 *  - `reports/{reportId}`       -> HazardReport
 *  - `clusters/{clusterId}`     -> HazardCluster
 *  - `workOrders/{workOrderId}` -> WorkOrder
 */

/**
 * Where a piece of AI output came from.
 * `on_device` / `in_cloud` mirror Firebase AI Logic's `InferenceSource` values
 * (web: `InferenceSource.ON_DEVICE` / `IN_CLOUD`; Android: `InferenceSource.ON_DEVICE` / `IN_CLOUD`).
 * `rule_based` = deterministic local fallback (no model was available).
 */
export type InferenceSource = 'on_device' | 'in_cloud' | 'rule_based'

/** Lifecycle of a report. The Android app listens for `repaired` to close the loop. */
export type ReportStatus =
  | 'queued' // written offline on the phone, waiting for network (Firestore pending write)
  | 'synced' // reached the server
  | 'escalated' // low confidence or high severity → sent to cloud for repair estimate
  | 'clustered' // merged into a HazardCluster on the dashboard
  | 'work_order' // included in an exported work order
  | 'repaired' // county marked repaired → phone shows "Repaired ✓"

export type HazardType =
  | 'pothole'
  | 'sinkhole'
  | 'washout'
  | 'flooding'
  | 'downed_tree'
  | 'signal_outage'
  | 'debris'
  | 'other'

/** Road class drives traffic-exposure weighting in the cost model. */
export type RoadClass = 'interstate' | 'expressway' | 'arterial' | 'collector' | 'local'

export interface CostRangeUsd {
  low: number
  high: number
}

/** Cloud escalation result (ONLY_IN_CLOUD) attached to a report. */
export interface Escalation {
  repairApproach: string
  costRangeUsd: CostRangeUsd
  /** Spanish translation of the summary (ONLY_IN_CLOUD — Spanish is not validated on-device). */
  spanishSummary: string | null
  source: InferenceSource
  createdAtMs: number
}

export interface HazardReport {
  id: string
  /** Region-agnostic: the app works anywhere with GPS; regionId just groups demo data. */
  regionId: string
  hazardType: HazardType
  /** 1 (cosmetic) … 5 (road closed / life-safety). */
  severity: 1 | 2 | 3 | 4 | 5
  /** ≤ 25 words, produced by on-device triage when possible. */
  summary: string
  /** Model self-reported confidence 0..1. Below Remote Config threshold → cloud escalation. */
  confidence: number
  /**
   * Combined passability decision written by current clients.
   * Display uses isImpassable(): severity ≥ 4 is always impassable; newer docs
   * also honor passable=false when passabilityReason is present.
   */
  passable: boolean
  /** Human-readable combined decision (severity + Storm Mode + safety rules). */
  passabilityReason?: string | null
  /** True when confidence is low or Storm Mode could not run on-device. */
  needsCloudReview?: boolean
  /** Wall-clock latency of the triage call, milliseconds. */
  triageLatencyMs?: number | null
  lat: number
  lng: number
  /** Human-readable street / intersection label (no house numbers). */
  locationLabel: string
  city: string
  roadClass: RoadClass
  /**
   * Free-text note typed by the resident. MAY CONTAIN PII (names, phone numbers).
   * Never sent to the cloud — the dashboard scrubs it ON-DEVICE first.
   */
  residentNote: string
  /** PII-scrubbed version of residentNote (ONLY_ON_DEVICE on Chrome desktop). */
  scrubbedNote: string | null
  scrubSource: InferenceSource | null
  /** Base64 JPEG thumbnail (no data: prefix), compressed to ≲ 100 KB so it fits in the doc. */
  thumbnailBase64: string | null
  /** Where the triage (type/severity/summary) was computed. */
  triageSource: InferenceSource
  status: ReportStatus
  /** Report was captured while Storm Mode (offline-first) was enabled. */
  stormMode: boolean
  createdAtMs: number
  syncedAtMs: number | null
  repairedAtMs: number | null
  escalation: Escalation | null
  clusterId: string | null
  /** Firebase Auth uid of the reporter (anonymous auth is fine). */
  reporterUid: string | null
  /** e.g. "Pixel 10" — useful for the demo, no device identifiers. */
  deviceModel: string | null
}

export { isImpassableReport as isImpassable } from '../lib/passability'

export interface LatLng {
  lat: number
  lng: number
}

/** Produced by `clusterAndRankInCloud` (ONLY_IN_CLOUD) after local Haversine pre-grouping. */
export interface HazardCluster {
  id: string
  regionId: string
  reportIds: string[]
  centroid: LatLng
  locationLabel: string
  hazardType: HazardType
  maxSeverity: number
  /** 0..100 from the local cost model, possibly adjusted by the cloud ranker. */
  priorityScore: number
  /** 1 = fix first. */
  priorityRank: number
  mergedSummary: string
  rationale: string
  /** Illustrative planning estimate from costModel.ts. */
  proactiveCostUsd: number
  avoidedCostUsd: number
  source: InferenceSource
  createdAtMs: number
}

export type WorkOrderStatus = 'open' | 'completed'

/** Produced by `generateWorkOrderInCloud` (ONLY_IN_CLOUD). Plain Markdown/CSV — no agency logos. */
export interface WorkOrder {
  id: string
  clusterId: string
  regionId: string
  title: string
  markdown: string
  csv: string
  status: WorkOrderStatus
  source: InferenceSource
  createdAtMs: number
}

/** Chrome built-in AI (Gemini Nano via Prompt API) status, as surfaced in the header. */
export type NanoStatus =
  | 'unknown'
  | 'unsupported' // not Chrome desktop 139+, or flag disabled
  | 'downloadable'
  | 'downloading'
  | 'ready'
  | 'error'

export interface Region {
  id: string
  name: string
  center: LatLng
  zoom: number
}
