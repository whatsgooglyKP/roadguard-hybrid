import type { ReactNode } from 'react'
import { COST_ASSUMPTIONS, formatUsd, scoreReports } from '../shared/costModel'
import { isImpassable, type HazardCluster, type HazardReport, type InferenceSource, type WorkOrder } from '../shared/types'
import { SeverityPill, SourceBadge, StatusBadge, hazardIcon, hazardLabel } from './Badges'

export type BusyAction = 'scrub' | 'summarize' | 'cluster' | 'workorder' | 'repair' | null

interface Props {
  report: HazardReport | null
  summary: { text: string; source: InferenceSource; latencyMs?: number } | undefined
  clusters: HazardCluster[]
  workOrders: Record<string, WorkOrder>
  busy: BusyAction
  busyClusterId: string | null
  onScrub: () => void
  onSummarize: () => void
  onCluster: () => void
  onWorkOrder: (cluster: HazardCluster) => void
  onDownload: (wo: WorkOrder, kind: 'md' | 'csv') => void
  onMarkRepaired: () => void
  onSelectReport: (id: string) => void
  confidenceThreshold: number
  autoEscalateMinSeverity: number
}

function Btn({ children, onClick, disabled, tone = 'slate', busy }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'emerald' | 'sky' | 'indigo' | 'green' | 'slate'; busy?: boolean }) {
  const tones = {
    emerald: 'bg-emerald-600 hover:bg-emerald-500',
    sky: 'bg-sky-600 hover:bg-sky-500',
    indigo: 'bg-indigo-600 hover:bg-indigo-500',
    green: 'bg-green-600 hover:bg-green-500',
    slate: 'bg-slate-700 hover:bg-slate-600',
  }
  return (
    <button onClick={onClick} disabled={disabled || busy} className={`${tones[tone]} rounded-md px-2.5 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50`}>
      {busy ? '⏳ Working…' : children}
    </button>
  )
}

export function DetailPanel(p: Props) {
  const r = p.report
  const score = r ? scoreReports([r]) : null
  const cluster = r?.clusterId ? p.clusters.find((c) => c.id === r.clusterId) : r ? p.clusters.find((c) => c.reportIds.includes(r.id)) : undefined
  const needsEscalation = r ? r.confidence < p.confidenceThreshold || r.severity >= p.autoEscalateMinSeverity : false

  return (
    <aside className="scroll-thin flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      {/* ── Selected report ─────────────────────────────────────────── */}
      {!r ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">Select a report on the map or in the feed.</div>
      ) : (
        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
          <div className="flex items-start gap-2">
            <SeverityPill severity={r.severity} />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-white">
                {hazardIcon[r.hazardType]} {hazardLabel(r.hazardType)} — {r.city}
              </h3>
              <p className="text-xs text-slate-400">
                {r.locationLabel} · {r.roadClass} · {r.lat.toFixed(4)}, {r.lng.toFixed(4)}
              </p>
            </div>
            <StatusBadge status={r.status} />
          </div>

          {r.thumbnailBase64 && <img src={`data:image/jpeg;base64,${r.thumbnailBase64}`} alt="Field photo" className="max-h-40 w-full rounded-lg object-cover" />}

          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-200">Field triage</span>
              <SourceBadge source={r.triageSource} latencyMs={r.triageLatencyMs} />
              <span className="text-slate-400">conf {(r.confidence * 100).toFixed(0)}%</span>
              {needsEscalation && (
                <span className="rounded bg-fuchsia-500/15 px-1.5 text-[10px] font-semibold text-fuchsia-300" title={`Remote Config: escalate if confidence < ${p.confidenceThreshold} or severity ≥ ${p.autoEscalateMinSeverity}`}>
                  cloud escalation rule
                </span>
              )}
            </div>
            <p className="text-slate-300">{r.summary}</p>
            <p className="text-slate-400">{isImpassable(r) ? '⛔ Not passable' : 'Passable by car'}{r.stormMode ? ' · captured in Storm Mode' : ''}{r.deviceModel ? ` · ${r.deviceModel}` : ''}</p>
            {r.passabilityReason && <p className="text-[11px] text-slate-500">{r.passabilityReason}</p>}
            {r.needsCloudReview && <p className="text-[11px] font-semibold text-fuchsia-300">Flagged for cloud review when online</p>}
          </div>

          <div className="space-y-1.5 rounded-lg bg-slate-950/60 p-2 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-200">Resident note</span>
              {!r.scrubbedNote && <span className="rounded bg-red-500/15 px-1.5 text-[10px] font-semibold text-red-300">contains PII · scrub before cloud</span>}
              {r.scrubbedNote && r.residentNote === r.scrubbedNote && (
                <span className="rounded bg-emerald-500/15 px-1.5 text-[10px] font-semibold text-emerald-300">scrubbed on the phone before sync</span>
              )}
            </div>
            <p className={r.scrubbedNote ? 'text-slate-500 line-through decoration-slate-600' : 'text-slate-300'}>{r.residentNote}</p>
            {r.scrubbedNote && (
              <div className="flex items-start gap-1.5">
                <SourceBadge source={r.scrubSource} compact />
                <p className="text-emerald-200">{r.scrubbedNote}</p>
              </div>
            )}
          </div>

          {p.summary && (
            <div className="rounded-lg bg-slate-950/60 p-2 text-xs">
              <div className="mb-1 flex items-center gap-1.5">
                <span className="font-semibold text-slate-200">Dispatch summary</span>
                <SourceBadge source={p.summary.source} latencyMs={p.summary.latencyMs} />
              </div>
              <p className="text-slate-200">{p.summary.text}</p>
            </div>
          )}

          {r.escalation && (
            <div className="rounded-lg bg-fuchsia-950/30 p-2 text-xs ring-1 ring-fuchsia-800/40">
              <div className="mb-1 flex items-center gap-1.5">
                <span className="font-semibold text-fuchsia-200">Cloud escalation</span>
                <SourceBadge source={r.escalation.source} />
              </div>
              <p className="text-slate-200">{r.escalation.repairApproach}</p>
              <p className="text-slate-400">
                Est. {formatUsd(r.escalation.costRangeUsd.low)}–{formatUsd(r.escalation.costRangeUsd.high)}
              </p>
              {r.escalation.spanishSummary && <p className="mt-1 italic text-slate-300">🇪🇸 {r.escalation.spanishSummary}</p>}
            </div>
          )}

          {score && (
            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-lg bg-slate-950/60 p-1.5">
                <div className="text-base font-bold text-white">{score.score}</div>
                <div className="text-slate-400">priority</div>
              </div>
              <div className="rounded-lg bg-slate-950/60 p-1.5">
                <div className="text-sm font-bold text-white">{formatUsd(score.proactiveCostUsd)}</div>
                <div className="text-slate-400">fix now*</div>
              </div>
              <div className="rounded-lg bg-slate-950/60 p-1.5">
                <div className="text-sm font-bold text-white">{formatUsd(score.expectedAvoidedCostUsd)}</div>
                <div className="text-slate-400">risk avoided*</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            <Btn tone="emerald" onClick={p.onScrub} busy={p.busy === 'scrub'}>🔒 Scrub PII (On-Device)</Btn>
            <Btn tone="sky" onClick={p.onSummarize} busy={p.busy === 'summarize'}>✨ Summarize (Hybrid)</Btn>
            <Btn tone="green" onClick={p.onMarkRepaired} busy={p.busy === 'repair'} disabled={r.status === 'repaired'}>
              {r.status === 'repaired' ? 'Repaired ✓' : '✅ Mark Repaired'}
            </Btn>
            {cluster && (
              <Btn tone="slate" onClick={() => p.onWorkOrder(cluster)} busy={p.busy === 'workorder' && p.busyClusterId === cluster.id}>
                📄 Export Work Order (MD/CSV)
              </Btn>
            )}
          </div>
        </section>
      )}

      {/* ── Clusters ────────────────────────────────────────────────── */}
      <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Repair priority queue</h3>
          <Btn tone="indigo" onClick={p.onCluster} busy={p.busy === 'cluster'}>☁️ Cluster &amp; Rank (Cloud)</Btn>
        </div>
        <p className="text-[11px] text-slate-400">
          Groups reports within 250 m locally (Haversine), then sends only scrubbed, compact summaries to the cloud to merge duplicates and rank repairs.
        </p>
        {p.clusters.length === 0 ? (
          <p className="text-xs text-slate-500">No clusters yet.</p>
        ) : (
          <ol className="space-y-1.5">
            {p.clusters.map((c) => {
              const wo = p.workOrders[c.id]
              return (
                <li key={c.id} className="rounded-lg bg-slate-950/60 p-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-5 w-5 items-center justify-center rounded bg-indigo-500/30 text-[11px] font-bold text-indigo-200">{c.priorityRank}</span>
                    <span className="font-semibold text-white">
                      {hazardIcon[c.hazardType]} {hazardLabel(c.hazardType)}
                    </span>
                    <span className="truncate text-slate-400">· {c.locationLabel}</span>
                    <span className="ml-auto shrink-0 font-bold text-white">{c.priorityScore}</span>
                    <SourceBadge source={c.source} compact />
                  </div>
                  <p className="mt-1 text-slate-300">{c.mergedSummary}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{c.rationale}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {c.reportIds.map((id) => (
                      <button key={id} onClick={() => p.onSelectReport(id)} className="rounded bg-slate-800 px-1.5 text-[10px] text-slate-300 hover:bg-slate-700">
                        {id}
                      </button>
                    ))}
                    <span className="ml-auto text-[11px] text-slate-400">
                      {formatUsd(c.proactiveCostUsd)} now vs {formatUsd(c.avoidedCostUsd)} risk*
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {!wo ? (
                      <Btn onClick={() => p.onWorkOrder(c)} busy={p.busy === 'workorder' && p.busyClusterId === c.id}>📄 Generate Work Order (Cloud)</Btn>
                    ) : (
                      <>
                        <SourceBadge source={wo.source} />
                        <Btn onClick={() => p.onDownload(wo, 'md')}>⬇ Markdown</Btn>
                        <Btn onClick={() => p.onDownload(wo, 'csv')}>⬇ CSV</Btn>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        <p className="text-[10px] leading-snug text-slate-500">
          * {COST_ASSUMPTIONS.label} Baselines {formatUsd(COST_ASSUMPTIONS.proactiveRepairUsd)} proactive vs {formatUsd(COST_ASSUMPTIONS.emergencyRepairUsd)} emergency; Fla. Stat. § 768.28(5) caps{' '}
          {formatUsd(COST_ASSUMPTIONS.liabilityCapPerPersonUsd)}/{formatUsd(COST_ASSUMPTIONS.liabilityCapPerIncidentUsd)}.
        </p>
      </section>
    </aside>
  )
}
