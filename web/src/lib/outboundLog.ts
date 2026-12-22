/**
 * In-memory "Under the hood" log of every AI / sync payload the dashboard
 * prepares. Judges can see exactly which fields left the browser.
 */
import type { InferenceSource } from '../shared/types'

export type OutboundDestination = 'on_device' | 'in_cloud' | 'local_only' | 'firestore'

export interface OutboundEntry {
  id: string
  atMs: number
  feature: string
  destination: OutboundDestination
  source: InferenceSource | 'pending'
  latencyMs: number | null
  fields: string[]
  payload: unknown
  note?: string
}

type Listener = (entries: OutboundEntry[]) => void

const MAX = 80
let entries: OutboundEntry[] = []
const listeners = new Set<Listener>()

function emit() {
  for (const l of listeners) l(entries)
}

export function recordOutbound( partial: Omit<OutboundEntry, 'id' | 'atMs'> & { atMs?: number }): OutboundEntry {
  const entry: OutboundEntry = {
    id: `out-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    atMs: partial.atMs ?? Date.now(),
    feature: partial.feature,
    destination: partial.destination,
    source: partial.source,
    latencyMs: partial.latencyMs,
    fields: partial.fields,
    payload: partial.payload,
    note: partial.note,
  }
  entries = [entry, ...entries].slice(0, MAX)
  emit()
  return entry
}

export function getOutboundLog(): OutboundEntry[] {
  return entries
}

export function subscribeOutboundLog(cb: Listener): () => void {
  listeners.add(cb)
  cb(entries)
  return () => {
    listeners.delete(cb)
  }
}

export function clearOutboundLog() {
  entries = []
  emit()
}

export function destinationForSource(source: InferenceSource): OutboundDestination {
  if (source === 'in_cloud') return 'in_cloud'
  if (source === 'on_device') return 'on_device'
  return 'local_only'
}
