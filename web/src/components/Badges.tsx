import type { InferenceSource, ReportStatus } from '../shared/types'

const base = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap'

export function SourceBadge({
  source,
  compact = false,
  latencyMs,
}: {
  source: InferenceSource | null | undefined
  compact?: boolean
  latencyMs?: number | null
}) {
  if (!source) return null
  const map: Record<InferenceSource, { label: string; cls: string; icon: string }> = {
    on_device: { label: 'On-Device', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40', icon: '📱' },
    in_cloud: { label: 'Cloud', cls: 'bg-sky-500/15 text-sky-300 ring-sky-500/40', icon: '☁️' },
    rule_based: { label: 'Local rules', cls: 'bg-slate-500/15 text-slate-300 ring-slate-500/40', icon: '⚙️' },
  }
  const m = map[source]
  return (
    <span className={`${base} ${m.cls}`} title={`Inference source: ${source}${latencyMs != null ? ` · ${latencyMs} ms` : ''}`}>
      <span aria-hidden>{m.icon}</span>
      {!compact && m.label}
      {latencyMs != null && <span className="font-medium opacity-80">{latencyMs} ms</span>}
    </span>
  )
}

export function StatusBadge({ status }: { status: ReportStatus }) {
  const map: Record<ReportStatus, { label: string; cls: string }> = {
    queued: { label: 'Queued', cls: 'bg-amber-500/15 text-amber-300 ring-amber-500/40' },
    synced: { label: 'Synced', cls: 'bg-slate-500/15 text-slate-300 ring-slate-500/40' },
    escalated: { label: 'Escalated', cls: 'bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/40' },
    clustered: { label: 'Clustered', cls: 'bg-indigo-500/15 text-indigo-300 ring-indigo-500/40' },
    work_order: { label: 'Work order', cls: 'bg-cyan-500/15 text-cyan-300 ring-cyan-500/40' },
    repaired: { label: 'Repaired ✓', cls: 'bg-green-500/20 text-green-300 ring-green-500/50' },
  }
  const m = map[status]
  return <span className={`${base} ${m.cls}`}>{m.label}</span>
}

export const SEVERITY_COLORS: Record<number, string> = {
  1: '#22c55e',
  2: '#84cc16',
  3: '#eab308',
  4: '#f97316',
  5: '#ef4444',
}

export function SeverityPill({ severity }: { severity: number }) {
  return (
    <span
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold text-slate-950"
      style={{ background: SEVERITY_COLORS[severity] ?? '#94a3b8' }}
      title={`Severity ${severity}/5`}
    >
      {severity}
    </span>
  )
}

export const hazardLabel = (t: string) => t.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())

export const hazardIcon: Record<string, string> = {
  pothole: '🕳️',
  sinkhole: '⚠️',
  washout: '🌊',
  flooding: '💧',
  downed_tree: '🌳',
  signal_outage: '🚦',
  debris: '🧱',
  other: '📍',
}
