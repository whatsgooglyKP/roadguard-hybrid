/**
 * Firebase bootstrap for the County Ops Dashboard.
 *
 * Services: App, App Check (reCAPTCHA Enterprise + debug token for local dev),
 * Auth (Anonymous + Google), Firestore (persistent offline cache), Remote Config,
 * and Firebase AI Logic (`firebase/ai`, Gemini Developer API backend).
 *
 * If VITE_FIREBASE_* env vars are missing, `firebase` is null and the UI runs in
 * Demo Mode (local state + deterministic local rules) with a "Connect Firebase" banner.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check'
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'
import { fetchAndActivate, getRemoteConfig, getValue, type RemoteConfig } from 'firebase/remote-config'
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai'

export const DEFAULT_CLOUD_MODEL = import.meta.env.VITE_CLOUD_MODEL_NAME || 'gemini-3.5-flash-lite'

/** Must match remoteconfig.template.json at the repo root. */
export const REMOTE_CONFIG_DEFAULTS = {
  confidence_escalation_threshold: 0.6,
  auto_escalate_min_severity: 4,
  cloud_model_name: DEFAULT_CLOUD_MODEL,
  cloud_enabled: true,
}

export interface RuntimeConfig {
  confidenceEscalationThreshold: number
  autoEscalateMinSeverity: number
  cloudModelName: string
  cloudEnabled: boolean
}

export interface FirebaseServices {
  app: FirebaseApp
  appCheck: AppCheck | null
  auth: Auth
  db: Firestore
  remoteConfig: RemoteConfig
  ai: AI
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId &&
    !String(firebaseConfig.projectId).startsWith('your-project'),
)

export const appCheckWarning: string | null = (() => {
  if (!isFirebaseConfigured) return null
  if (!import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY && !(import.meta.env.DEV && import.meta.env.VITE_APPCHECK_DEBUG_TOKEN)) {
    return 'App Check is not configured (set VITE_RECAPTCHA_ENTERPRISE_SITE_KEY). Firebase AI Logic calls will be rejected while App Check is enforced.'
  }
  return null
})()

declare global {
  // eslint-disable-next-line no-var
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined
}

function initServices(): FirebaseServices | null {
  if (!isFirebaseConfigured) return null
  try {
    const app = initializeApp(firebaseConfig)

    // ── App Check ─────────────────────────────────────────────────────────
    // Local dev: set the debug flag BEFORE initializeAppCheck. "true" prints a
    // fresh debug token in the console; any other value is used as the token.
    // Never enable debug tokens in production builds.
    let appCheck: AppCheck | null = null
    // Only read in dev: in production builds this folds to `undefined`, so the token is never bundled.
    const debugToken = import.meta.env.DEV ? import.meta.env.VITE_APPCHECK_DEBUG_TOKEN : undefined
    if (import.meta.env.DEV && debugToken) {
      globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken === 'true' ? true : debugToken
    }
    const siteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY
    if (siteKey || (import.meta.env.DEV && debugToken)) {
      appCheck = initializeAppCheck(app, {
        // With a debug token set, the SDK swaps in the debug provider; a site key
        // is still required by the constructor, so use a placeholder in dev.
        provider: new ReCaptchaEnterpriseProvider(siteKey || 'debug-placeholder-site-key'),
        isTokenAutoRefreshEnabled: true,
      })
    }

    // ── Auth ──────────────────────────────────────────────────────────────
    const auth = getAuth(app)

    // ── Firestore with persistent offline cache (multi-tab) ───────────────
    const db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })

    // ── Remote Config ─────────────────────────────────────────────────────
    const remoteConfig = getRemoteConfig(app)
    remoteConfig.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 60_000 : 3_600_000
    remoteConfig.defaultConfig = REMOTE_CONFIG_DEFAULTS

    // ── Firebase AI Logic (Gemini Developer API backend, free tier) ───────
    const ai = getAI(app, { backend: new GoogleAIBackend() })

    return { app, appCheck, auth, db, remoteConfig, ai }
  } catch (err) {
    console.error('[RoadGuard] Firebase init failed — falling back to Demo Mode', err)
    return null
  }
}

export const firebase: FirebaseServices | null = initServices()

/** Fetch + activate Remote Config and return typed values (defaults in Demo Mode). */
export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  const fallback: RuntimeConfig = {
    confidenceEscalationThreshold: REMOTE_CONFIG_DEFAULTS.confidence_escalation_threshold,
    autoEscalateMinSeverity: REMOTE_CONFIG_DEFAULTS.auto_escalate_min_severity,
    cloudModelName: REMOTE_CONFIG_DEFAULTS.cloud_model_name,
    cloudEnabled: REMOTE_CONFIG_DEFAULTS.cloud_enabled,
  }
  if (!firebase) return fallback
  try {
    await fetchAndActivate(firebase.remoteConfig)
  } catch (err) {
    console.warn('[RoadGuard] Remote Config fetch failed; using defaults/cached values', err)
  }
  const rc = firebase.remoteConfig
  return {
    confidenceEscalationThreshold: getValue(rc, 'confidence_escalation_threshold').asNumber() || fallback.confidenceEscalationThreshold,
    autoEscalateMinSeverity: getValue(rc, 'auto_escalate_min_severity').asNumber() || fallback.autoEscalateMinSeverity,
    cloudModelName: getValue(rc, 'cloud_model_name').asString() || fallback.cloudModelName,
    cloudEnabled: getValue(rc, 'cloud_enabled').asBoolean(),
  }
}

/**
 * Demo/ops path: Google sign-in (or a custom `ops` / `admin` claim) may read the
 * full report feed and write clusters / work orders. Anonymous field reporters
 * can only read their own documents.
 */
export function isOpsUser(user: User | null): boolean {
  if (!user) return false
  if (user.providerData.some((p) => p.providerId === 'google.com')) return true
  return false
}

export function watchAuth(cb: (user: User | null) => void): () => void {
  if (!firebase) {
    cb(null)
    return () => {}
  }
  return onAuthStateChanged(firebase.auth, cb)
}

export async function signInAnon(): Promise<User | null> {
  if (!firebase) return null
  const cred = await signInAnonymously(firebase.auth)
  return cred.user
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!firebase) return null
  const cred = await signInWithPopup(firebase.auth, new GoogleAuthProvider())
  return cred.user
}
