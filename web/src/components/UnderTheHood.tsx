import { useEffect, useState } from 'react'
import { clearOutboundLog, subscribeOutboundLog, type OutboundEntry } from '../lib/outboundLog'

const destLabel: Record<OutboundEntry['destination'], string> = {
  on_device: 'stayed on this device',
  in_cloud: 'left the browser → cloud Gemini',
  local_only: 'local rules only — nothing left',
  firestore: 'Firestore sync',
}

export function UnderTheHood() {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<OutboundEntry[]>([])

  useEffect(() => subscribeOutboundLog(setEntries), [])

  return (
    <section className="border-t border-slate-800 bg-slate-950/80">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-2 text-left text-xs text-slate-300 hover:bg-slate-900"
      >
        <span className="font-semibold text-white">Under the hood — outbound request log</span>
        <span className="text-slate-500">
          {entries.length} call{entries.length === 1 ? '' : 's'} · {open ? 'hide' : 'show'}
        </span>
      </button>
      {open && (
        <div className="scroll-thin max-h-56 overflow-y-auto px-4 pb-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
            <p>Each row lists the fields that left this browser (or stayed local). Raw resident notes are never included on cloud calls.</p>
            <button type="button" onClick={() => clearOutboundLog()} className="text-slate-400 underline decoration-dotted">
              Clear
            </button>
          </div>
          {entries.length === 0 ? (
            <p className="text-xs text-slate-500">No AI calls yet. Scrub, summarize, cluster, or export a work order to populate this log.</p>
          ) : (
            <ol className="space-y-2">
              {entries.map((e) => (
                <li key={e.id} className="rounded-lg bg-slate-900/80 p-2 text-[11px] ring-1 ring-slate-800">
                  <div className="flex flex-wrap items-center gap-2 text-slate-200">
                    <span className="font-semibold">{e.feature}</span>
                    <span className="text-slate-400">{destLabel[e.destination]}</span>
                    <span className="text-slate-500">{e.source}</span>
                    {e.latencyMs != null && <span className="text-slate-400">{e.latencyMs} ms</span>}
                    <span className="ml-auto text-slate-600">{new Date(e.atMs).toLocaleTimeString()}</span>
                  </div>
                  <p className="mt-1 text-slate-400">fields: {e.fields.join(', ')}</p>
                  {e.note && <p className="mt-0.5 text-amber-200/80">{e.note}</p>}
                  <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap text-[10px] text-slate-500">{JSON.stringify(e.payload, null, 2)}</pre>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  )
}
