import { useCallback, useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { ConnectBanner } from './components/ConnectBanner'
import { DetailPanel, type BusyAction } from './components/DetailPanel'
import { Header } from './components/Header'
import { MapView } from './components/MapView'
import { ReportFeed, type SourceFilter, type StatusFilter } from './components/ReportFeed'
import { UnderTheHood } from './components/UnderTheHood'
import { appCheckWarning, firebase, isFirebaseConfigured, isOpsUser, loadRuntimeConfig, REMOTE_CONFIG_DEFAULTS, signInAnon, signInWithGoogle, watchAuth, type RuntimeConfig } from './lib/firebase'
import {
  checkChromeNano,
  clusterAndRankInCloud,
  configureCloud,
  generateWorkOrderInCloud,
  initializeChromeNano,
  scrubPiiOnDevice,
  summarizeReportHybrid,
} from './lib/hybridAi'
import { markRepaired, saveClusters, saveScrub, saveWorkOrder, seedReports, subscribeReports } from './lib/reportsRepo'
import { downloadText } from './lib/workOrderFormat'
import { DEFAULT_REGION_ID, REGIONS } from './shared/regions'
import { SEED_REPORTS } from './shared/seedReports'
import { isImpassable, type HazardCluster, type HazardReport, type InferenceSource, type NanoStatus, type WorkOrder } from './shared/types'

interface Toast {
  id: number
  kind: 'info' | 'error' | 'success'
  text: string
}

export default function App() {
  const connected = Boolean(firebase)
  const [regionId, setRegionId] = useState(DEFAULT_REGION_ID)
  const region = REGIONS.find((r) => r.id === regionId) ?? REGIONS[0]

  const [reports, setReports] = useState<HazardReport[]>([])
  const [pendingWrites, setPendingWrites] = useState(0)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [user, setUser] = useState<User | null>(null)
  const [runtime, setRuntime] = useState<RuntimeConfig>({
    confidenceEscalationThreshold: REMOTE_CONFIG_DEFAULTS.confidence_escalation_threshold,
    autoEscalateMinSeverity: REMOTE_CONFIG_DEFAULTS.auto_escalate_min_severity,
    cloudModelName: REMOTE_CONFIG_DEFAULTS.cloud_model_name,
    cloudEnabled: REMOTE_CONFIG_DEFAULTS.cloud_enabled,
  })

  const [nanoStatus, setNanoStatus] = useState<NanoStatus>('unknown')
  const [nanoProgress, setNanoProgress] = useState<number | null>(null)
  const [stormMode, setStormMode] = useState(false)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [summaries, setSummaries] = useState<Record<string, { text: string; source: InferenceSource; latencyMs?: number }>>({})
  const [clusters, setClusters] = useState<HazardCluster[]>([])
  const [workOrders, setWorkOrders] = useState<Record<string, WorkOrder>>({})
  const [busy, setBusy] = useState<BusyAction>(null)
  const [busyClusterId, setBusyClusterId] = useState<string | null>(null)
  const [seeding, setSeeding] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000)
  }, [])

  // ── Boot: auth, remote config, Nano status, connectivity ──────────────
  useEffect(() => {
    const unsub = watchAuth((u) => {
      setUser(u)
      if (!u && firebase) signInAnon().catch((e) => console.warn('[RoadGuard] anonymous sign-in failed', e))
    })
    loadRuntimeConfig().then((rc) => {
      setRuntime(rc)
      configureCloud({ modelName: rc.cloudModelName, enabled: rc.cloudEnabled })
    })
    checkChromeNano().then(setNanoStatus)
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      unsub()
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const ops = isOpsUser(user)

  // ── Live Firestore feed (or Demo Mode local state) ─────────────────────
  // Tightened rules: only the reporter or an ops user (Google sign-in / ops claim)
  // can read the full feed. Anonymous dashboard sessions must sign in with Google.
  useEffect(() => {
    if (!firebase || !user || !ops) return
    const scoped = regionId === 'anywhere' ? null : regionId
    return subscribeReports(
      scoped,
      (snap) => {
        setReports(snap.reports)
        setPendingWrites(snap.pendingWrites)
      },
      (err) => toast('error', `Firestore: ${err.message}`),
    )
  }, [regionId, user, ops, toast])

  const patchLocal = (id: string, patch: Partial<HazardReport>) => setReports((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  const visible = useMemo(() => {
    return reports.filter((r) => {
      if (regionId !== 'anywhere' && r.regionId !== regionId) return false
      if (stormMode && !(r.stormMode || isImpassable(r))) return false
      if (statusFilter === 'open' && r.status === 'repaired') return false
      if (statusFilter !== 'all' && statusFilter !== 'open' && r.status !== statusFilter) return false
      if (sourceFilter !== 'all' && r.triageSource !== sourceFilter) return false
      return true
    })
  }, [reports, regionId, stormMode, statusFilter, sourceFilter])

  const selected = reports.find((r) => r.id === selectedId) ?? null

  // ── Actions ────────────────────────────────────────────────────────────
  const onSeed = async () => {
    setSeeding(true)
    try {
      if (firebase) {
        if (!ops) {
          toast('error', 'Sign in with Google to seed demo reports (ops path).')
          return
        }
        await seedReports(SEED_REPORTS, user?.uid ?? null)
        toast('success', 'Seeded 20 fictional Central Florida reports to Firestore.')
      } else {
        setReports(SEED_REPORTS.map((r) => ({ ...r })))
        toast('info', 'Demo Mode: loaded 20 fictional reports into local state.')
      }
      setClusters([])
      setWorkOrders({})
    } catch (e) {
      toast('error', `Seeding failed: ${(e as Error).message}`)
    } finally {
      setSeeding(false)
    }
  }

  const onInitNano = async () => {
    setNanoStatus('downloading')
    setNanoProgress(0)
    try {
      const s = await initializeChromeNano((f) => setNanoProgress(f))
      setNanoStatus(s)
      toast(s === 'ready' ? 'success' : 'info', s === 'ready' ? 'Gemini Nano is ready on this device.' : `Chrome Nano status: ${s}`)
    } catch (e) {
      setNanoStatus('error')
      toast('error', `On-device init failed: ${(e as Error).message}`)
    } finally {
      setNanoProgress(null)
    }
  }

  const onScrub = async () => {
    if (!selected) return
    setBusy('scrub')
    try {
      const res = await scrubPiiOnDevice(selected.residentNote)
      patchLocal(selected.id, { scrubbedNote: res.text, scrubSource: res.source })
      if (firebase) await saveScrub(selected.id, res.text, res.source)
      if (res.note) toast('info', res.note)
    } catch (e) {
      toast('error', `Scrub failed: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const onSummarize = async () => {
    if (!selected) return
    setBusy('summarize')
    try {
      const res = await summarizeReportHybrid(selected)
      setSummaries((s) => ({ ...s, [selected.id]: { text: res.text, source: res.source, latencyMs: res.latencyMs } }))
      if (res.note) toast('info', res.note)
    } catch (e) {
      toast('error', `Summarize failed: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const onCluster = async () => {
    const pool = reports.filter((r) => regionId === 'anywhere' || r.regionId === regionId)
    if (pool.length === 0) return toast('info', 'Seed or capture some reports first.')
    setBusy('cluster')
    try {
      const res = await clusterAndRankInCloud(pool)
      setClusters(res.clusters)
      if (res.note) toast('info', res.note)
      const merged = res.clusters.filter((c) => c.reportIds.length > 1).length
      toast('success', `${res.clusters.length} repair clusters (${merged} merged duplicates) from ${res.preGroupCount} local groups.`)
      if (firebase) await saveClusters(res.clusters)
      else res.clusters.forEach((c) => c.reportIds.forEach((id) => patchLocal(id, { clusterId: c.id, status: 'clustered' })))
    } catch (e) {
      toast('error', `Cluster & Rank failed: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const onWorkOrder = async (cluster: HazardCluster) => {
    setBusy('workorder')
    setBusyClusterId(cluster.id)
    try {
      const members = reports.filter((r) => cluster.reportIds.includes(r.id))
      const { workOrder, note } = await generateWorkOrderInCloud(cluster, members)
      if (note) toast('info', note)
      setWorkOrders((w) => ({ ...w, [cluster.id]: workOrder }))
      if (firebase) await saveWorkOrder(workOrder, cluster.reportIds)
      else cluster.reportIds.forEach((id) => patchLocal(id, { status: 'work_order' }))
      toast('success', `Work order ready: ${workOrder.title}`)
    } catch (e) {
      toast('error', `Work order failed: ${(e as Error).message}`)
    } finally {
      setBusy(null)
      setBusyClusterId(null)
    }
  }

  const onDownload = (wo: WorkOrder, kind: 'md' | 'csv') => {
    const slug = wo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)
    if (kind === 'md') downloadText(`work-order-${slug}.md`, wo.markdown, 'text/markdown')
    else downloadText(`work-order-${slug}.csv`, wo.csv, 'text/csv')
  }

  const onMarkRepaired = async () => {
    if (!selected) return
    setBusy('repair')
    try {
      patchLocal(selected.id, { status: 'repaired', repairedAtMs: Date.now() })
      if (firebase) await markRepaired(selected.id)
      toast('success', firebase ? 'Marked repaired — reporter’s phone will show “Repaired ✓”.' : 'Marked repaired (Demo Mode, local only).')
    } catch (e) {
      toast('error', `Update failed: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const onGoogleSignIn = async () => {
    try {
      await signInWithGoogle()
    } catch (e) {
      toast('error', `Google sign-in failed: ${(e as Error).message}`)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <Header
        regions={REGIONS}
        regionId={regionId}
        onRegionChange={setRegionId}
        nanoStatus={nanoStatus}
        nanoProgress={nanoProgress}
        onInitNano={onInitNano}
        stormMode={stormMode}
        onStormModeChange={setStormMode}
        connected={connected}
        online={online}
        pendingWrites={pendingWrites}
        user={user}
        onGoogleSignIn={onGoogleSignIn}
      />
      <ConnectBanner configured={isFirebaseConfigured && connected} appCheckWarning={appCheckWarning} needsOpsSignIn={Boolean(connected && user && !ops)} onGoogleSignIn={onGoogleSignIn} />

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)_400px]">
        <div className="min-h-0 border-r border-slate-800 bg-slate-900/40 max-lg:h-[45vh]">
          <ReportFeed
            reports={visible}
            totalCount={reports.length}
            selectedId={selectedId}
            onSelect={setSelectedId}
            statusFilter={statusFilter}
            onStatusFilter={setStatusFilter}
            sourceFilter={sourceFilter}
            onSourceFilter={setSourceFilter}
            onSeed={onSeed}
            seeding={seeding}
          />
        </div>
        <div className="relative min-h-[50vh]">
          <MapView reports={visible} clusters={clusters} region={region} selectedId={selectedId} onSelect={setSelectedId} />
          <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-slate-300 ring-1 ring-slate-700">
            Severity: <span className="text-green-400">●1</span> <span className="text-lime-400">●2</span> <span className="text-yellow-400">●3</span>{' '}
            <span className="text-orange-400">●4</span> <span className="text-red-400">●5</span> · dashed ring = queued offline
          </div>
        </div>
        <div className="min-h-0 border-l border-slate-800 bg-slate-900/40">
          <DetailPanel
            report={selected}
            summary={selected ? summaries[selected.id] : undefined}
            clusters={clusters}
            workOrders={workOrders}
            busy={busy}
            busyClusterId={busyClusterId}
            onScrub={onScrub}
            onSummarize={onSummarize}
            onCluster={onCluster}
            onWorkOrder={onWorkOrder}
            onDownload={onDownload}
            onMarkRepaired={onMarkRepaired}
            onSelectReport={setSelectedId}
            confidenceThreshold={runtime.confidenceEscalationThreshold}
            autoEscalateMinSeverity={runtime.autoEscalateMinSeverity}
          />
        </div>
      </main>

      <UnderTheHood />

      <div className="pointer-events-none fixed bottom-4 right-4 z-[1000] flex w-96 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg px-3 py-2 text-xs shadow-lg ring-1 ${
              t.kind === 'error' ? 'bg-red-950 text-red-200 ring-red-800' : t.kind === 'success' ? 'bg-emerald-950 text-emerald-200 ring-emerald-800' : 'bg-slate-900 text-slate-200 ring-slate-700'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
