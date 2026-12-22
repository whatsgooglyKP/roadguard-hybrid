import { isImpassable, type HazardReport, type InferenceSource, type ReportStatus } from '../shared/types'
import { SeverityPill, SourceBadge, StatusBadge, hazardIcon, hazardLabel } from './Badges'

export type StatusFilter = 'all' | 'open' | ReportStatus
export type SourceFilter = 'all' | InferenceSource

interface Props {
  reports: HazardReport[]
  totalCount: number
  selectedId: string | null
  onSelect: (id: string) => void
  statusFilter: StatusFilter
  onStatusFilter: (f: StatusFilter) => void
  sourceFilter: SourceFilter
  onSourceFilter: (f: SourceFilter) => void
  onSeed: () => void
  seeding: boolean
}

const timeAgo = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60_000)
  if (m < 60) return `${Math.max(m, 0)}m ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'queued', label: 'Queued' },
  { value: 'escalated', label: 'Escalated' },
  { value: 'clustered', label: 'Clustered' },
  { value: 'repaired', label: 'Repaired' },
]

export function ReportFeed(p: Props) {
  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="space-y-2 border-b border-slate-800 p-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Live report feed <span className="text-slate-400">({p.reports.length}/{p.totalCount})</span>
          </h2>
          <button
            onClick={p.onSeed}
            disabled={p.seeding}
            className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {p.seeding ? 'Seeding…' : 'Seed 20 Demo Reports'}
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {STATUS_OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => p.onStatusFilter(o.value)}
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
                p.statusFilter === o.value ? 'bg-white text-slate-900 ring-white' : 'text-slate-300 ring-slate-700 hover:bg-slate-800'
              }`}
            >
              {o.label}
            </button>
          ))}
          <select
            value={p.sourceFilter}
            onChange={(e) => p.onSourceFilter(e.target.value as SourceFilter)}
            className="ml-auto rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200 ring-1 ring-slate-700"
            aria-label="Filter by triage source"
          >
            <option value="all">Any triage source</option>
            <option value="on_device">On-Device triage</option>
            <option value="in_cloud">Cloud triage</option>
            <option value="rule_based">Local rules</option>
          </select>
        </div>
      </div>

      <ul className="scroll-thin min-h-0 flex-1 divide-y divide-slate-800/80 overflow-y-auto">
        {p.reports.length === 0 && (
          <li className="p-6 text-center text-sm text-slate-400">
            No reports yet. Click <span className="font-semibold text-white">Seed 20 Demo Reports</span> or capture one with the Android Field App.
          </li>
        )}
        {p.reports.map((r) => (
          <li key={r.id}>
            <button
              onClick={() => p.onSelect(r.id)}
              className={`flex w-full gap-2.5 px-3 py-2.5 text-left transition hover:bg-slate-800/60 ${p.selectedId === r.id ? 'bg-slate-800 ring-1 ring-inset ring-indigo-500/60' : ''}`}
            >
              <SeverityPill severity={r.severity} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="font-semibold text-white">
                    {hazardIcon[r.hazardType]} {hazardLabel(r.hazardType)}
                  </span>
                  <span className="truncate text-slate-400">· {r.city}</span>
                  <span className="ml-auto shrink-0 text-[10px] text-slate-500">{timeAgo(r.createdAtMs)}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-300">{r.summary}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <SourceBadge source={r.triageSource} latencyMs={r.triageLatencyMs} compact />
                  <StatusBadge status={r.status} />
                  {r.stormMode && <span className="text-[11px] text-amber-300">⛈️</span>}
                  {isImpassable(r) && <span className="text-[11px] font-semibold text-red-300">⛔ impassable</span>}
                  {r.scrubbedNote && <span className="text-[11px] text-emerald-300">🔒 scrubbed</span>}
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
