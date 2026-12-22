# RoadGuard Hybrid — 5-minute judge guide

This is the shortest path through the hosted dashboard and the Android Field App. Demo data is fictional (555-01xx numbers). No agency logos.

**Live dashboard:** [https://roadguard-hybrid.web.app](https://roadguard-hybrid.web.app)  
**Android APK:** [GitHub Releases](https://github.com/whatsgooglyKP/roadguard-hybrid/releases/latest)  
**Longer demo script:** [DEMO_SCRIPT.md](DEMO_SCRIPT.md)

---

## Minute 0–1 · Open the dashboard

1. Open the hosted dashboard in **Chrome desktop 139+**.
2. Click **Sign in with Google**. Firestore rules no longer let an anonymous browser read every report. Google sign-in is the documented **ops / demo path**. A custom `ops` or `admin` claim also works if you set one with the Admin SDK.
3. If the header says **Demo Mode**, Firebase env vars were not baked into that build. You can still click **Seed 20 Demo Reports** and every AI button will run **Local rules**.
4. Click **Seed 20 Demo Reports**. Confirm pins on the Central Florida map.

**Cloud buttons on the hosted build** need App Check. Until a reCAPTCHA Enterprise site key is present at build time, Cluster & Rank / Work Order / Summarize fall back to **Local rules** and say so in the toast. That fallback is intentional.

### Enable reCAPTCHA Enterprise App Check (hosted cloud AI)

Do this once per Firebase project, then rebuild Hosting:

1. Firebase Console → **Security → App Check → Apps** → the **Web** app.
2. Register **reCAPTCHA Enterprise**. Create a key whose allowed domains include `roadguard-hybrid.web.app` and `localhost` only if you also use it locally.
3. Put the site key in `web/.env.local` as `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=...` (never commit it).
4. From the repo root, rebuild and redeploy Hosting so the key is in the production bundle:
   ```bash
   cd web && npm ci && npm run build
   cd .. && firebase deploy --only hosting,firestore:rules
   ```
5. Reload the hosted dashboard. Cloud badges should read **Cloud** instead of **Local rules**.

Local `npm run dev` can use `VITE_APPCHECK_DEBUG_TOKEN` instead. See the root README.

---

## Minute 1–2 · Privacy on the dashboard

1. Select `demo-001` (I-4 / Ivanhoe). The resident note contains a fictional name and phone.
2. Click **Scrub PII (On-Device)**. The raw line is struck through; the scrubbed line uses `[NAME]` / `[PHONE]`.
3. Open **Under the hood — outbound request log** at the bottom. The scrub row should say the raw note **stayed on this device**. Summarize / Cluster rows list the exact fields that left the browser. Raw `residentNote` is not in those payloads.

If Chrome Nano is not ready, the scrub badge reads **Local rules**. The raw note still does not go to a cloud model.

---

## Minute 2–3 · Hybrid routing

1. Click **Summarize (Hybrid)** on the selected report. The badge shows **On-Device**, **Cloud**, or **Local rules**, plus **latency in ms**.
2. Click **Cluster & Rank**. The browser pre-groups reports within 250 m, then sends only compact scrubbed summaries if cloud AI is allowed.
3. On rank #1, **Generate Work Order**, then download Markdown or CSV.
4. **Mark Repaired** on a report if you also have the phone app open.

---

## Minute 3–5 · Android Field App

1. Install the debug APK from the latest GitHub Release. Grant Camera and Location.
2. Open the app **once while online** so anonymous auth can complete.
3. Read the **Gemini Nano** card: Ready / Downloadable / Unavailable.
4. Optional: type a note with a fictional name and 555 number, then **Capture hazard**.
5. After capture:
   - The triage chip shows the inference source and latency.
   - Passability uses severity, Storm Mode, and safety rules — not `severity < 4` alone.
   - **Under the hood** on the triage card lists what left the prompt / phone.
   - The raw note is stored only on the device. Firestore receives `scrubbedNote`.
6. If you captured in airplane mode, turn the radio back on and confirm the report appears on the dashboard **after you are signed in with Google**.

**Judge APK caveat:** the Release build is a debug APK. Cloud Firebase AI Logic calls on a new phone may fail App Check until that device’s debug token is registered. On-device Nano and local rules still run. See the README install section.

---

## What “good” looks like

| Check | Pass signal |
|---|---|
| Privacy | Android Firestore docs have scrubbed notes; dashboard outbound log shows no raw note on cloud calls |
| Hybrid | Badges match the routing table; latency is printed next to the badge |
| Offline | Airplane-mode capture queues, then syncs |
| Ops path | Google sign-in loads the feed; anonymous browsers do not see everyone else’s reports |
| Honesty | Pixel 10 RDD2022 accuracy / latency numbers are **not** claimed until Kevin runs that hardware eval |

## Remaining manual steps (Kevin)

1. Add the reCAPTCHA Enterprise key and redeploy Hosting + the tightened Firestore rules.
2. Run the Pixel 10 on-device RDD2022 eval and paste **only measured** numbers into the README.
3. Update Devpost copy and re-record the demo video so it shows Google ops sign-in, phone-side scrubbing, latency badges, and the outbound log.
