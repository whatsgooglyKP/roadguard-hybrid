# RoadGuard Hybrid

**On-scene road hazard triage that keeps working when the towers don't.**

**Demo video: [Watch on YouTube](https://youtu.be/5fUiEzwM0OM)** · **Live dashboard: [roadguard-hybrid.web.app](https://roadguard-hybrid.web.app)** · **Android APK: [GitHub Releases](https://github.com/whatsgooglyKP/roadguard-hybrid/releases/latest)**

RoadGuard Hybrid is a two-platform app built on **Firebase AI Logic hybrid inference** for the
[#BuildHybridAI hackathon](https://firebasehybridaihackathon.devpost.com/):

- **Android Field App** (Kotlin + Jetpack Compose): a resident or road crew snaps a photo of a pothole, sinkhole
  depression, storm washout, downed tree, or dark signal. **Gemini Nano on the phone** turns it into structured
  triage JSON in seconds, even in **airplane mode**. Reports queue in Firestore's offline cache and sync when signal
  returns. Low-confidence or severe reports are escalated to **cloud Gemini** for a repair approach, a rough cost range,
  and a Spanish translation.
- **Chrome Desktop County Ops Dashboard** (Vite + React + TypeScript): a live map and feed where an operator
  **scrubs resident PII on-device** (Gemini Nano in Chrome) before anything touches a cloud model, then uses cloud
  Gemini to **merge duplicate reports, rank repairs, and export a plain Markdown/CSV work order**. Clicking
  **Mark Repaired** pushes **"Repaired ✓"** back to the reporter's phone.

The app is **region-agnostic** (any GPS coordinate works). The demo data is **20 fictional reports across
Greater Orlando / Central Florida**: Orlando (I-4, SR-408, Colonial Dr), Winter Park, Sanford, Kissimmee, Eustis,
Tavares, Mount Dora, Clermont, and Apopka. Hurricanes, flash floods, sinkholes, and rural dead zones make offline AI
a real need there.

> **No real people, no agency endorsement.** Every resident name and phone number in the demo data is fictional
> (555-01xx numbers). RoadGuard Hybrid is not affiliated with, and uses no logos or seals of, any city, county,
> state DOT, or federal agency.

---

## Install the Android app (judges)

Download the Field App APK from the latest GitHub Release:

**[github.com/whatsgooglyKP/roadguard-hybrid/releases/latest](https://github.com/whatsgooglyKP/roadguard-hybrid/releases/latest)**

1. Open that link on an Android phone and download the APK.
2. If Android blocks the install, allow this source under **Settings → Apps → Special app access → Install unknown apps** (wording varies by version), then install.
3. Grant **Camera** and **Location** when the app asks.

**Requirements**

- **Android 8.0 or later.** `minSdk` is 26, required by `firebase-ai-ondevice`.
- **Gemini Nano** is served by AICore on supported devices. The in-app **Gemini Nano (on-device)** card reports `Ready`, `Downloadable`, `Downloading`, or `Unavailable`. If it says Downloadable, stay on Wi-Fi with the app in the foreground and tap **Download on-device model**. Nano is not available on every phone; this app was developed and demoed on a Pixel 10.

**What works offline (no cell or Wi-Fi)**

- Photo capture and GPS.
- Writing the report into Firestore's on-device offline cache (it syncs when connectivity returns).
- Photo → structured triage (`PREFER_ON_DEVICE`) when Nano is **Ready**.
- Storm Mode passability (`ONLY_ON_DEVICE`) when Nano is **Ready**.
- If Nano is unavailable or an AI call fails, triage and the driver safety tip fall back to deterministic **local rules** in the app. Those rules do not depend on App Check or a network connection.

**App Check and cloud features**

The file on the Release is a **debug APK**. Debug builds use Firebase's debug App Check provider, which issues a *per-device* token. A judge's device will not have that token registered, so **cloud** Firebase AI Logic calls (repair escalation, Spanish translation, and the cloud half of `PREFER_ON_DEVICE` when Nano is unavailable) may be rejected. On-device Nano inference and the local-rules fallback still run on the phone. Firestore rules let an anonymous reporter read only their own reports; they do not check App Check. After a successful phone sign-in, queued reports sync to Firestore. The hosted dashboard must **Sign in with Google** (ops path) before those reports appear on the map.

The hosted dashboard at [roadguard-hybrid.web.app](https://roadguard-hybrid.web.app) does not need the APK.

**Judge path (5 minutes):** [docs/JUDGES.md](docs/JUDGES.md).

---

## Hybrid AI routing table

Every model call goes through the Firebase AI Logic SDKs: `firebase/ai` on web, and `com.google.firebase:firebase-ai`
+ `firebase-ai-ondevice` on Android. There are no direct model API calls. App Check is enforced.

| # | Platform | Feature | Mode | Why this mode |
|---|----------|---------|------|---------------|
| 1 | Android | Photo + note hint → structured triage JSON (type, severity 1–5, ≤25-word summary, confidence, passable) | `PREFER_ON_DEVICE` | Must work in dead zones and during outages. On phones without Nano it falls back to the cloud automatically. The resident hint is omitted unless Nano is **Ready**, and any hint that is sent is scrubbed of names, phones, emails, and street addresses. |
| 2 | Android | **Storm Mode** passability check ("can a car get through?") | `ONLY_ON_DEVICE` | Guaranteed to run locally with no network. It never quietly waits on a cell tower during a hurricane. |
| 3 | Android | Driver safety tip shown after capture | `PREFER_IN_CLOUD` | Better wording when online, but still answers offline through Nano. |
| 4 | Android | Repair escalation (approach + rough cost range), used when confidence is below the Remote Config threshold or severity is at or above the minimum | `ONLY_IN_CLOUD` | Needs a larger model. Queued and run automatically when connectivity returns. |
| 5 | Android | Spanish translation of the summary | `ONLY_IN_CLOUD` | Nano is only validated for English and Korean, so Spanish goes to the cloud on purpose. |
| 6 | Chrome | **PII scrub** of resident notes (names, phones, emails, street addresses → `[NAME]` `[PHONE]` `[EMAIL]` `[ADDRESS]`) | `ONLY_ON_DEVICE` | Raw notes must never reach a cloud model. If Nano is unavailable, deterministic local regex rules run instead. There is **no** cloud fallback. The Android app runs the same local rules **on the phone at capture** and syncs only `scrubbedNote`. |
| 7 | Chrome | One-line dispatch summary per report | `PREFER_ON_DEVICE` | Fast and free locally, and works in any browser through the cloud fallback. Only redacted text goes in. The UI badges the real `inferenceSource`. |
| 8 | Chrome | **Cluster & rank**: merge duplicate reports, adjust priority | `ONLY_IN_CLOUD` | Reasoning across many reports exceeds Nano's budget. Reports are **pre-grouped locally by Haversine distance (≤250 m)**, and only compact, scrubbed summaries are sent. |
| 9 | Chrome | Work order generation → Markdown + CSV download | `ONLY_IN_CLOUD` | Long structured output (more than Nano's ~256-token sweet spot). Plain text with no agency branding. |

**Remote Config** (`remoteconfig.template.json`) tunes the routing without a release:
`confidence_escalation_threshold = 0.6`, `auto_escalate_min_severity = 4`, `cloud_model_name`, `cloud_enabled = true`
(a kill switch that keeps both apps fully on-device).

**On-device limits we design around:** single-turn only, text plus **one** image, ~4,000 input tokens (photos are
downscaled to 512 px on the long edge), output kept short, foreground only on Android, and English/Korean validated.
Tools and Search grounding are cloud-only.

---

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Android Field App (Pixel 10)"]
    CAM[Camera + GPS] --> TRI{{"Triage<br/>PREFER_ON_DEVICE"}}
    CAM --> STORM{{"Storm passability<br/>ONLY_ON_DEVICE"}}
    TRI --> NANO_A[(Gemini Nano<br/>AICore)]
    STORM --> NANO_A
    TRI --> FS_A[(Firestore<br/>offline cache)]
    ESC{{"Escalation + Spanish<br/>ONLY_IN_CLOUD"}}
  end

  subgraph Firebase["Firebase"]
    AC[App Check]
    AUTH[Auth: Anonymous + Google]
    FS[(Cloud Firestore<br/>reports / clusters / workOrders)]
    RC[Remote Config<br/>thresholds + model + kill switch]
    AIL[Firebase AI Logic<br/>Gemini Developer API]
  end

  subgraph Chrome["Chrome Desktop Ops Dashboard"]
    MAP[Leaflet map + live feed]
    SCRUB{{"PII scrub<br/>ONLY_ON_DEVICE"}}
    SUM{{"Summary<br/>PREFER_ON_DEVICE"}}
    HAV[Haversine pre-group<br/>TypeScript]
    CLU{{"Cluster & rank<br/>ONLY_IN_CLOUD"}}
    WO{{"Work order MD/CSV<br/>ONLY_IN_CLOUD"}}
    SCRUB --> NANO_W[(Gemini Nano<br/>Chrome Prompt API)]
    SUM --> NANO_W
    HAV --> CLU --> WO
  end

  FS_A <-- "sync when online" --> FS
  ESC --> AIL
  CLU --> AIL
  WO --> AIL
  SUM -. fallback .-> AIL
  TRI -. fallback .-> AIL
  FS <--> MAP
  MAP -- "Mark Repaired" --> FS
  FS -- "Repaired ✓ listener" --> Phone
  AC -.protects.- AIL
  RC -.-> Phone
  RC -.-> Chrome
```

**Firestore schema:** `web/src/shared/types.ts` and `android/.../data/HazardReport.kt` describe the same document,
field for field. Timestamps are epoch milliseconds, enums are snake_case strings, and photos are stored as a ≤~100 KB
base64 JPEG thumbnail inside the doc, so Firestore offline sync handles them with no Cloud Storage dependency.

**Privacy / access:** Android scrubs the resident note on the phone before the Firestore write and keeps the raw
string in on-device `SharedPreferences` only. `firestore.rules` lets a reporter read only their own reports.
The dashboard ops feed requires Google sign-in (demo/ops path) or an `ops` / `admin` custom claim.
`clusters` and `workOrders` are ops-only. Deploy the updated rules with Hosting.

**Passability** is no longer `severity < 4` alone. Capture combines severity, Storm Mode `ONLY_ON_DEVICE`, and
deterministic safety rules, stores `passabilityReason`, and sets `needsCloudReview` when confidence is low.

---

## Repo layout

```
roadguard-hybrid/
├── LICENSE                     Apache-2.0
├── firebase.json               Hosting (web/dist), Firestore, Remote Config, emulators
├── firestore.rules             Reporter-only reads; Google/ops dashboard path; validated report schema
├── firestore.indexes.json
├── remoteconfig.template.json  confidence_escalation_threshold, auto_escalate_min_severity, cloud_model_name, cloud_enabled
├── web/                        Chrome desktop County Ops Dashboard (Vite + React + TS + Tailwind + Leaflet)
│   ├── .env.example
│   └── src/
│       ├── shared/             types.ts · costModel.ts · seedReports.ts · regions.ts
│       ├── lib/                firebase.ts · hybridAi.ts · reportsRepo.ts · geo.ts · pii.ts · workOrderFormat.ts · passability.ts · triageValidate.ts · outboundLog.ts
│       └── components/         Header · MapView · ReportFeed · DetailPanel · Badges · ConnectBanner
└── android/                    Kotlin + Jetpack Compose Field App
    ├── ANDROID_SETUP.md
    └── app/src/main/java/dev/roadguard/hybrid/
        ├── RoadGuardApp.kt  MainActivity.kt
        ├── ai/HybridTriageService.kt
        ├── data/            HazardReport.kt · ReportRepository.kt · RemoteConfigManager.kt
        └── ui/              FieldReportScreen.kt · FieldViewModel.kt · Theme.kt
```

---

## Quickstart: Web (Chrome desktop dashboard)

**Requirements:** Node 20+ and Chrome desktop **139+**.

**Windows PowerShell helpers:** `scripts/run-local.ps1` and `scripts/deploy-hosting.ps1`
read `VITE_FIREBASE_*` from `web/.env.local` (or the environment), not from hardcoded values.
Copy `web/.env.example` → `web/.env.local` and fill in the Firebase web config first.
If those values are missing, the scripts exit with a setup message and never print secrets.
See [docs/PREWORK.md](docs/PREWORK.md) for the one-liners.

```bash
cd web
npm install
npm run dev            # http://localhost:5173. Runs in Demo Mode until you add Firebase config
```

In **Demo Mode** (no `.env.local`), the dashboard renders fully. *Seed 20 Demo Reports* loads the fictional data
locally, and every AI button runs deterministic local rules, badged **"Local rules"**.

### 1. Connect Firebase

1. Firebase Console → create or select a project → **AI Services → AI Logic → Get started**. Choose the
   **Gemini Developer API** (free tier, no billing). The wizard enforces App Check for AI Logic.
2. Enable **Firestore** (Native mode), **Authentication** (Anonymous + Google providers), **Remote Config**, and
   **App Check**.
3. Register a **Web app**, then copy `web/.env.example` → `web/.env.local` and fill in the `VITE_FIREBASE_*` values.
4. App Check → Apps → your web app → register **reCAPTCHA Enterprise** and put the site key in
   `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`.
5. Deploy rules, indexes, and Remote Config from the repo root:
   ```bash
   npm i -g firebase-tools && firebase login
   cp .firebaserc.example .firebaserc   # set your project id
   firebase deploy --only firestore:rules,firestore:indexes,remoteconfig
   ```

### 2. App Check debug token (localhost)

`VITE_APPCHECK_DEBUG_TOKEN=true` (the default in `.env.example`) sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` in
**dev builds only**, before `initializeAppCheck`. Run `npm run dev` and open DevTools → Console. Copy the line
`AppCheck debug token: "…"`, then go to Firebase Console → **Security → App Check → Apps → ⋮ → Manage debug tokens → Add**.
Paste that token into `.env.local` as `VITE_APPCHECK_DEBUG_TOKEN=<token>` so it stays stable. **Never commit it.**
Don't add `localhost` to the reCAPTCHA allowed domains.

### 3. Turn on Gemini Nano in Chrome

1. `chrome://settings/help`: update to Chrome **139+** (desktop).
2. `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → **Enabled** → Relaunch.
3. In the dashboard, click **Init On-Device AI**. This calls the SDK's `GenerativeModel.initializeDeviceModel()`,
   which needs a user gesture, and shows download progress. When the header reads **"Gemini Nano ready"**, *Scrub PII*
   and *Summarize* show the **📱 On-Device** badge.
   (Check it in DevTools: `await LanguageModel.availability()` → `available`.)

### 4. Build and deploy

```bash
cd web && npx tsc -b --noEmit && npm run build     # zero errors
cd .. && firebase deploy --only hosting
```

**For judges:** the dashboard is hosted at [roadguard-hybrid.web.app](https://roadguard-hybrid.web.app).
Follow **[docs/JUDGES.md](docs/JUDGES.md)** for the 5-minute path, Google ops sign-in, and reCAPTCHA Enterprise setup.
The Android APK and install steps are in **[Install the Android app (judges)](#install-the-android-app-judges)**
above. Never commit App Check debug tokens, `web/.env.local`, or `google-services.json`.

### Tests and the PII benchmark

```bash
cd web
npm ci
npm run typecheck
npm run lint
npm test
npm run benchmark:pii    # writes docs/pii-benchmark.json
```

Android JVM unit tests (PII scrubber, hint sanitizer, passability, local-rules fallback, triage guardrails):

```bash
cd android
# google-services.json is git-ignored. For unit tests only you may copy the placeholder:
# cp app/google-services.json.example app/google-services.json
./gradlew :app:testDebugUnitTest
```

---

## Measured

Numbers below were produced on this repository by the commands in the previous section. They are **not** Pixel 10 hardware results.

| Check | Result |
|---|---|
| Web Vitest | **35 / 35** tests passed (`pii`, `geo` pre-grouping, `costModel`, `workOrderFormat`, triage/passability guardrails) |
| Web typecheck | `tsc -b --noEmit` exited 0 |
| Web lint | `oxlint` exited 0 (existing Fast Refresh warnings in `Badges.tsx` only) |
| PII-scrub benchmark | **30** notes (20 seed + 10 synthetic), **56** gold PII spans, **recall 1.00**, **precision 1.00**, **0** misses. Artifact: [`docs/pii-benchmark.json`](docs/pii-benchmark.json). Scrubber: deterministic `redactPiiLocally` in `web/src/lib/pii.ts`. |
| Android unit tests | **14 / 14** passed (`./gradlew :app:testDebugUnitTest`) — PII scrubber, `hintFrom` name/phone/email stripping, passability, local-rules fallback, triage guardrails |

### Pixel 10 on-device RDD2022 run (pending — do not invent numbers)

Kevin still needs to run the on-device RDD2022 evaluation on the Pixel 10. This README does **not** report Pixel 10 accuracy, latency, or any other hardware benchmark. After that run, paste only the measured figures here.

---

## Known Limits

- Android capture still writes `roadClass = "local"` and an empty `city`. Those fields are not yet resolved from OSM or a reverse geocoder.
- Hosted cloud AI buttons need a **reCAPTCHA Enterprise** site key in the Hosting build (`VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`). Without it, cloud steps fall back to **Local rules**.
- Tightened Firestore rules must be deployed (`firebase deploy --only firestore:rules`). Until then the live project still uses the previous world-readable signed-in rules.
- Dashboard ops access uses Google sign-in as the documented demo path. A production deployment should set an `ops` custom claim.
- Deterministic PII rules are cue- and pattern-based. Unusual name formats without a cue or adjacent contact can still slip through; the committed benchmark reports the measured recall/precision on the labeled set only.
- Pixel 10 on-device RDD2022 accuracy and latency are pending the hardware run above.
- The judge APK is a debug build; cloud AI on a new phone may fail App Check until that device token is registered.

---

## Quickstart: Android (Pixel 10)

See **[android/ANDROID_SETUP.md](android/ANDROID_SETUP.md)** for the full checklist. Short version:

1. Firebase Console → add an **Android app** with package `dev.roadguard.hybrid` → download `google-services.json` →
   place it at `android/app/google-services.json` (git-ignored).
2. Open `android/` in Android Studio (or Antigravity) → Sync → Run on the Pixel 10 (debug build).
3. Logcat filter `DebugAppCheckProvider` → copy the debug secret → Console → App Check → Manage debug tokens.
4. In the app, tap **Download on-device model** if the Nano card says *Downloadable*.
5. Turn on **airplane mode**, then capture a hazard. You get on-device triage, a **📱 On-Device** badge, and a
   "1 queued → will sync" counter. Turn airplane mode off and watch it appear on the dashboard map, then get escalated
   in the cloud.

---

## Cost and priority model (illustrative)

`web/src/shared/costModel.ts` scores each report or cluster from 0 to 100 using severity, road-class exposure,
corroborating reports, passability, Storm Mode, and a benefit/cost ratio:

- **$4,200** proactive repair vs **$185,000** emergency repair. These are **illustrative planning assumptions** carried
  over from prior work, not agency data.
- Liability exposure is bounded by **Florida Statutes § 768.28(5)** sovereign-immunity caps: **$200,000 per person /
  $300,000 per incident**.

This is not legal advice and not an official estimate. Replace the numbers with a real agency's unit costs before
using it for decisions.

---

## Built Nov 26–30, 2026

RoadGuard Hybrid was built for #BuildHybridAI between **Thu Nov 26 and Mon Nov 30, 2026** (deadline 5:00 PM ET):

- **Nov 26:** repo scaffold, shared Firestore schema, cost model, Chrome dashboard with real Firebase AI Logic hybrid
  calls, Android Field App starter, and a Gemini Nano go/no-go on Pixel 10.
- **Nov 27:** Android capture → on-device triage → offline queue → cloud escalation, plus Storm Mode.
- **Nov 28:** dashboard live data, on-device PII scrub, cloud clustering and work orders, and the "Repaired ✓" loop.
- **Nov 29:** polish, README, demo video.
- **Nov 30:** bug fixes and submission.

## Prior work (disclosure)

Some domain logic is adapted from Kevin's earlier Knight Hacks project,
**[spotinsight-ai-knighthacks](https://github.com/whatsgooglyKP/spotinsight-ai-knighthacks)** (Python/LightGBM on road
sensor data, no Gemini/Firebase). From it, we **ported only**:

- the proactive-vs-emergency cost framing (**$4,200 vs $185,000**), relabeled here as **illustrative assumptions**;
- the **Florida § 768.28 $200K / $300K** liability-cap context;
- the general shape of the repair work-order template.

All code in this repository (both apps, the Firebase AI Logic integration, the hybrid routing, the offline sync, the PII
scrubbing, and the clustering) was written new during the hackathon period above.

## License

[Apache License 2.0](LICENSE)
