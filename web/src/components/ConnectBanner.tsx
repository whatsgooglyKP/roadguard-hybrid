export function ConnectBanner({
  configured,
  appCheckWarning,
  needsOpsSignIn,
  onGoogleSignIn,
}: {
  configured: boolean
  appCheckWarning: string | null
  needsOpsSignIn?: boolean
  onGoogleSignIn?: () => void
}) {
  if (configured && !appCheckWarning && !needsOpsSignIn) return null
  return (
    <div className="border-b border-amber-700/50 bg-amber-950/60 px-4 py-2 text-xs text-amber-200">
      {!configured ? (
        <>
          <span className="font-semibold">Demo Mode — Connect Firebase.</span> Copy <code className="rounded bg-amber-900/60 px-1">web/.env.example</code> to{' '}
          <code className="rounded bg-amber-900/60 px-1">web/.env.local</code>, add your Firebase web config + App Check key, and restart{' '}
          <code className="rounded bg-amber-900/60 px-1">npm run dev</code>. Until then, AI actions use deterministic local rules (badged “Local rules”) and data stays in this tab.
        </>
      ) : needsOpsSignIn ? (
        <>
          <span className="font-semibold">Ops sign-in required.</span> Firestore rules let anonymous field reporters read only their own reports.
          Sign in with Google to open the county ops feed, seed demo data, cluster, and write work orders.{' '}
          {onGoogleSignIn && (
            <button type="button" onClick={onGoogleSignIn} className="ml-1 rounded bg-amber-800 px-2 py-0.5 font-semibold text-white">
              Sign in with Google
            </button>
          )}
        </>
      ) : (
        <>
          <span className="font-semibold">App Check:</span> {appCheckWarning}
        </>
      )}
    </div>
  )
}
