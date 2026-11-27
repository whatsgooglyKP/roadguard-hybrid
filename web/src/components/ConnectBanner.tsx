export function ConnectBanner({ configured, appCheckWarning }: { configured: boolean; appCheckWarning: string | null }) {
  if (configured && !appCheckWarning) return null
  return (
    <div className="border-b border-amber-700/50 bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
      {!configured ? (
        <>
          <span className="font-semibold">Demo Mode — Connect Firebase.</span> Copy <code className="rounded bg-amber-900/60 px-1">web/.env.example</code> to{' '}
          <code className="rounded bg-amber-900/60 px-1">web/.env.local</code>, add your Firebase web config + App Check key, and restart{' '}
          <code className="rounded bg-amber-900/60 px-1">npm run dev</code>. Until then, AI actions use deterministic local rules (badged “Local rules”) and data stays in this tab.
        </>
      ) : (
        <>
          <span className="font-semibold">App Check:</span> {appCheckWarning}
        </>
      )}
    </div>
  )
}
