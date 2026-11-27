import type { User } from 'firebase/auth'
import type { NanoStatus, Region } from '../shared/types'

interface Props {
  regions: Region[]
  regionId: string
  onRegionChange: (id: string) => void
  nanoStatus: NanoStatus
  nanoProgress: number | null
  onInitNano: () => void
  stormMode: boolean
  onStormModeChange: (v: boolean) => void
  connected: boolean
  online: boolean
  pendingWrites: number
  user: User | null
  onGoogleSignIn: () => void
}

const nanoText: Record<NanoStatus, string> = {
  unknown: 'Checking…',
  unsupported: 'Not available',
  downloadable: 'Ready to download',
  downloading: 'Downloading…',
  ready: 'Gemini Nano ready',
  error: 'Error',
}

export function Header(p: Props) {
  const nanoDot =
    p.nanoStatus === 'ready' ? 'bg-emerald-400' : p.nanoStatus === 'downloading' ? 'bg-amber-400 animate-pulse' : p.nanoStatus === 'downloadable' ? 'bg-sky-400' : 'bg-slate-500'
  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900/80 px-4 py-3 backdrop-blur">
      <div className="flex items-center gap-2">
        <img src="/favicon.svg" alt="" className="h-8 w-8" />
        <div>
          <h1 className="text-base font-bold leading-tight tracking-tight text-white">RoadGuard Hybrid — County Ops Dashboard</h1>
          <p className="text-[11px] text-slate-400">Hybrid on-device + cloud AI road triage · Firebase AI Logic</p>
        </div>
      </div>

      <label className="ml-2 flex items-center gap-2 rounded-lg bg-slate-800/80 px-2 py-1 text-xs text-slate-300 ring-1 ring-slate-700">
        <span aria-hidden>📍</span>
        <select
          className="bg-transparent font-medium text-white outline-none"
          value={p.regionId}
          onChange={(e) => p.onRegionChange(e.target.value)}
          aria-label="Region"
        >
          {p.regions.map((r) => (
            <option key={r.id} value={r.id} className="bg-slate-900">
              {r.name}
            </option>
          ))}
        </select>
      </label>

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-lg bg-slate-800/80 px-2.5 py-1 text-xs ring-1 ring-slate-700" title="Chrome built-in AI (Prompt API) status">
          <span className={`h-2 w-2 rounded-full ${nanoDot}`} />
          <span className="text-slate-300">
            Chrome Nano: <span className="font-semibold text-white">{nanoText[p.nanoStatus]}</span>
            {p.nanoProgress !== null && p.nanoStatus === 'downloading' && ` ${Math.round(p.nanoProgress * 100)}%`}
          </span>
          {p.nanoStatus !== 'ready' && p.nanoStatus !== 'unsupported' && (
            <button onClick={p.onInitNano} className="rounded-md bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-500">
              Init On-Device AI
            </button>
          )}
          {p.nanoStatus === 'unsupported' && (
            <a
              className="text-sky-300 underline decoration-dotted"
              href="https://firebase.google.com/docs/ai-logic/hybrid-on-device-inference?platform=web"
              target="_blank"
              rel="noreferrer"
              title="Needs Chrome desktop 139+ with chrome://flags/#prompt-api-for-gemini-nano-multimodal-input enabled"
            >
              setup
            </a>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-800/80 px-2.5 py-1 text-xs ring-1 ring-slate-700">
          <input type="checkbox" className="accent-amber-500" checked={p.stormMode} onChange={(e) => p.onStormModeChange(e.target.checked)} />
          <span className={p.stormMode ? 'font-semibold text-amber-300' : 'text-slate-300'}>⛈️ Storm Mode</span>
        </label>

        <div className="flex items-center gap-2 rounded-lg bg-slate-800/80 px-2.5 py-1 text-xs ring-1 ring-slate-700">
          <span className={`h-2 w-2 rounded-full ${p.connected ? (p.online ? 'bg-emerald-400' : 'bg-amber-400') : 'bg-slate-500'}`} />
          <span className="text-slate-300">
            {p.connected ? (p.online ? 'Firebase connected' : 'Offline — cached') : 'Demo Mode'}
            {p.pendingWrites > 0 && <span className="ml-1 text-amber-300">· {p.pendingWrites} queued</span>}
          </span>
          {p.connected && (!p.user || p.user.isAnonymous) && (
            <button onClick={p.onGoogleSignIn} className="rounded-md bg-slate-700 px-2 py-0.5 font-semibold text-white hover:bg-slate-600">
              Sign in with Google
            </button>
          )}
          {p.user && !p.user.isAnonymous && <span className="text-slate-400">{p.user.displayName ?? 'Signed in'}</span>}
        </div>
      </div>
    </header>
  )
}
