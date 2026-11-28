# RoadGuard Hybrid — 3:00 Demo Script

**Presenter:** Kevin (Eustis, FL) · **Region:** Greater Orlando / Central Florida · **Fake data only, no agency logos or seals on screen.**

Legend: 📱 = Pixel 10 screen-record · 🖥️ = Chrome dashboard · ⚠️ = depends on something **not yet verified** (see [Unverified items](#unverified-items)).
Button and chip names below are copied from the code (`web/src/components/*`, `android/.../ui/FieldReportScreen.kt`).

## Links

| What | Where |
|---|---|
| Local dashboard (primary for the demo) | `cd web && npm run dev` → <http://localhost:5173> (uses `.env.local` incl. App Check debug token, so **cloud AI works**) |
| Hosted dashboard | <https://roadguard-hybrid.web.app> — ⚠️ only once deployed; see README/hand-off. Hosted build has **no** debug token, so cloud buttons fall back to "Local rules" until a reCAPTCHA Enterprise key is added. |
| Source | <https://github.com/whatsgooglyKP/roadguard-hybrid> (Apache-2.0) |

---

## Pre-demo checklist (do all of this *before* hitting record)

**Chrome (laptop)**
- [ ] Chrome desktop **139+**. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → **Enabled** → relaunch. (Also enable `#optimization-guide-on-device-model` → *Enabled BypassPerfRequirement* if Nano stays "Not available".)
- [ ] Open <http://localhost:5173>. Header should read **Firebase connected** (not "Demo Mode").
- [ ] Click **Init On-Device AI** in the header and wait until it says **Chrome Nano: Gemini Nano ready** (download is large — do this the day before).
- [ ] Region dropdown = **Greater Orlando / Central Florida**.
- [ ] Click **Seed 20 Demo Reports** once (left feed). Confirm 20 pins on the map, filters set to **All** / **Any triage source**. Don't click **Cluster & Rank** yet (rehearse once, then re-seed to reset).
- [ ] Second browser tab: Firebase Console → Remote Config (`roadguard-hybrid`) showing `auto_escalate_min_severity = 4` and `confidence_escalation_threshold = 0.6`. Close any tab showing keys/tokens.
- [ ] Hide bookmarks bar, notifications, and anything with real names/emails.

**Pixel 10**
- [ ] App installed, USB/wireless debugging connected, opened at least once **online** (so Remote Config + anonymous auth are cached).
- [ ] Card **Gemini Nano (on-device)** shows **Ready** (tap **Download on-device model** if it says *Downloadable*; wait for the bar to finish).
- [ ] Register the Android App Check debug token (Logcat `DebugAppCheckProvider`) in Firebase Console → App Check → Apps → RoadGuard Field → *Manage debug tokens* (needed for the cloud escalation after reconnect).
- [ ] **Airplane mode prep:** rehearse the whole flow once, then delete rehearsal reports from the console (or just use fresh ones). Turn **Airplane mode ON** *before* Beat 2 starts; leave a notification-shade shortcut so one swipe toggles it.
- [ ] **Pre-type the note** in the *Optional note* field: `Deep pothole, right lane. Call me back — Sam Carter, 407-555-0100.` (fictional 555-01xx number; this feeds the PII beat.)
- [ ] Pick a **severe** hazard photo (deep pothole / sinkhole / washout, severity ≥ 4) saved in the gallery or ready to shoot. **No faces, license plates, street signs with real agency logos.** Test it: the triage card must show severity **4–5** so the Remote Config escalation beat works.
- [ ] Screen-record phone (Android Studio Device Mirroring or `scrcpy`) — hide notifications / Do Not Disturb on.
- [ ] Storm Mode switch stays **off** (skip to stay under 3:00).

**Everything**
- [ ] Fake data only. No real resident names, phones, addresses. No county/city/FDOT seals or logos on screen.
- [ ] Run the full script out loud twice with a stopwatch; target **2:50**.

---

## Script (3:00)

### Beat 1 — 0:00–0:30 · Who it's for, the problem, the Firebase solution
**Screen:** 🖥️ Dashboard full-screen, map of Central Florida with 20 pins. Slowly mouse over the **I-4 / Ivanhoe** cluster. (Optional: 3-second title card "RoadGuard Hybrid".)

**Narration (≈75 words):**
> "Hey, I'm Kevin, from Eustis, Florida. After a Central Florida thunderstorm, road crews depend on residents to report potholes and washouts — but the worst spots have no cell signal, and every report is full of names and phone numbers. RoadGuard Hybrid fixes that with Firebase AI Logic's hybrid inference: Gemini Nano runs on the device when you're offline or the data is private, and cloud Gemini only steps in for the heavy lifting. Let me show you."

### Beat 2 — 0:30–1:00 · Airplane-mode, on-device triage (Pixel 10)
**Screen:** 📱 Airplane mode is already ON.
1. Point at the chip **"Offline — reports queue locally"** and the card **Gemini Nano (on-device) → Ready**.
2. Tap **Capture hazard** (allow camera/location if prompted) and take / pick the pothole photo. Progress text shows **Triaging…**.
3. The triage card appears: severity box, hazard type, **📱 On-Device** chip, confidence %, status chip **Queued (offline)**, and the top chip **1 queued → will sync**.

**Narration (≈68 words):**
> "Here's my Pixel 10 in airplane mode — see the chip, 'Offline, reports queue locally,' and Gemini Nano says Ready. I tap Capture hazard and snap this pothole. And that's a full AI triage with zero network. The card says On-Device, with severity, confidence, and a summary, and the report's sitting in Firestore's offline cache as Queued. Nothing has left this phone."

⚠️ Depends on: Nano **Ready** on the Pixel 10 (not yet verified — Plan B below).

### Beat 3 — 1:00–1:20 · Remote Config escalation
**Screen:** 📱 Zoom on the fuchsia chip **☁️ Cloud escalation queued** under the triage card. Then 5-second cut to 🖥️ Firebase Console → **Remote Config** tab: highlight `auto_escalate_min_severity = 4` and `confidence_escalation_threshold = 0.6`.

**Narration (≈50 words):**
> "This one's severe, so it trips our Remote Config rule: anything severity four or higher, or confidence under sixty percent, gets escalated to the cloud. You can see 'Cloud escalation queued.' Those thresholds live in Firebase Remote Config, so I can retune every phone in the field without shipping an update."

⚠️ Depends on: the photo triaging at severity ≥ 4 (or confidence < 60%) on Nano.

### Beat 4 — 1:20–1:50 · Reconnect → sync → Chrome dashboard
**Screen:**
1. 📱 Swipe down, turn **Airplane mode OFF**. Chips flip to **Online** and **All synced**; status chip changes from *Queued (offline)* → *Synced* / **Escalated**.
2. 📱 Within seconds an escalation block appears under the card: **☁️ repair approach**, **Est. $…–$… (rough)**, and **🇪🇸 Spanish summary**. (If it hasn't appeared after ~10 s, move on — it will fill in.)
3. 🖥️ Switch to Chrome. Header shows **Firebase connected**. The new report is at the top of the feed (dashed ring on map clears as it syncs). Click it. Point at the **Field triage** row: **📱 On-Device** badge + the **cloud escalation rule** tag.

**Narration (≈58 words):**
> "Airplane mode off — the phone reconnects, flips to All synced, and the cloud escalation kicks in: a repair approach, a rough cost range, and a Spanish summary for the crew. And over on my Chrome dashboard, that same report just landed on the map, still badged On-Device. It went from a dead zone to the county's screen on its own."

⚠️ Depends on: Firestore sync from the physical phone; Android App Check debug token registered; Android → Firestore rules/indexes deployed (`reporterUid + createdAtMs` index); report's GPS landing in Central Florida (Kevin is in Eustis, so it should).

### Beat 5 — 1:50–2:10 · On-device PII scrub (Chrome Nano)
**Screen:** 🖥️ With the new report selected, point at **Resident note** → red tag **contains PII · stays local**. Click **🔒 Scrub PII (On-Device)**. The raw note gets struck through; below it an emerald **📱 On-Device** badge and the scrubbed text (`[NAME]`, `[PHONE]`). Header still shows **Chrome Nano: Gemini Nano ready**.
*(Backup if the phone note didn't sync: click report `demo-001` "I-4 EB near Ivanhoe Blvd exit" — "Jordan Rivera, 407-555-0142".)*

**Narration (≈55 words):**
> "The resident's note has a name and a phone number. I click Scrub PII, On-Device, and that runs Gemini Nano right inside Chrome — only-on-device, so the raw note never touches the cloud. Struck through, replaced with NAME and PHONE, with the on-device badge. Every cloud call from here only ever sees the scrubbed text."

⚠️ Depends on: Chrome Nano **ready** on Kevin's laptop (if not, badge reads **⚙️ Local rules** — still correct and the narration holds; say "local rules" instead).

### Beat 6 — 2:10–2:35 · Cloud cluster, rank, work order
**Screen:** 🖥️ Click **☁️ Cluster & Rank (Cloud)** (right panel, *Repair priority queue*). Toast: *"N repair clusters (M merged duplicates) from K local groups."* Scroll the ranked list: #1 cluster with score, merged summary, rationale, **☁️ Cloud** badge. Click **📄 Generate Work Order (Cloud)** on rank #1 → buttons **⬇ Markdown** / **⬇ CSV** appear; click **⬇ Markdown** (file downloads).

**Narration (≈52 words):**
> "Now the cloud half. Cluster and Rank first groups reports by distance right here in the browser, then sends only scrubbed, compact summaries to Gemini, which merges duplicates and ranks the repairs. Twenty reports become a priority queue. I generate a work order for the top one and download Markdown or CSV for the crew."

⚠️ Depends on: cloud AI working on the machine you record from (local `npm run dev` with debug token ✅; hosted site ⚠️ until reCAPTCHA Enterprise key is added). If cloud fails, a toast says it fell back and the badge reads **⚙️ Local rules** — don't narrate "Gemini" in that case (see Plan B).

### Beat 7 — 2:35–2:50 · Mark Repaired closes the loop
**Screen:** 🖥️ Select the phone's report (click its id chip in the cluster, or in the feed). Click **✅ Mark Repaired** → toast *"Marked repaired — reporter's phone will show 'Repaired ✓'."* Button turns **Repaired ✓**. 📱 Cut to the phone: the report's status chip now reads **Repaired ✓** (green).

**Narration (≈27 words):**
> "Crew fixes it, I hit Mark Repaired — and right on the reporter's phone, the status flips to Repaired. That's the whole loop, from the field to the fix and back."

### Beat 8 — 2:50–3:00 · Architecture close
**Screen:** 🖥️ Architecture diagram (README mermaid on GitHub, or one slide): Phone ↔ Firestore ↔ Chrome; Nano boxes on both ends; Firebase AI Logic, Remote Config, App Check.

**Narration (≈35 words):**
> "Phone and Chrome, Nano plus cloud, Remote Config for control, App Check to protect the model, Firestore to sync it all — one Firebase AI Logic hybrid SDK. I'm Kevin, and this is RoadGuard Hybrid. Thanks for watching."

**Total narration ≈ 430 words ≈ 2:50 at a relaxed pace (actions overlap the narration).** Beats 4 and 6 are the ones most likely to run long — trim the Spanish-summary mention first.

---

## Plan B — Pixel 10 Gemini Nano not working

Symptom: the **Gemini Nano (on-device)** card says **Unavailable** / **Error**, or triage chip says **☁️ Cloud** / **⚙️ Rules** instead of **📱 On-Device**.

1. **Make Chrome the on-device showcase.** Move the PII scrub to the front: after Beat 1, jump to the Beat 5 actions (**🔒 Scrub PII (On-Device)** with **Chrome Nano: Gemini Nano ready**), and say: *"Same Firebase AI Logic hybrid API, same ONLY_ON_DEVICE mode — here Nano is running inside Chrome."* Also click **✨ Summarize (Hybrid)** to show PREFER_ON_DEVICE with the badge.
2. **Phone still shows hybrid + offline queue.** With Nano unavailable, the app says *"Triage will use the cloud model (PREFER_ON_DEVICE fallback)."* Keep the phone beats but change the narration for Beat 2 to:
   > "My Pixel's on-device model is still downloading, so watch what the hybrid mode does: it prefers on-device, and when Nano isn't available it falls back to the cloud — and if I'm offline, the report still queues locally in Firestore and syncs the moment I'm back."
   Do the capture **online** (so the cloud fallback works), then **airplane mode on → capture again** to show the **Queued (offline)** card (this will show **⚙️ Rules** if no model is reachable — say so honestly), then airplane off → sync → dashboard.
3. Don't claim "On-Device" on the phone for anything that shows ☁️/⚙️ chips — the badges are the source of truth, and judges can see them.
4. If the whole phone fails: screen-record the emulator (Medium Phone API 37.0) for the offline-queue + sync beats (Nano shows Unavailable there; be upfront), and keep the Chrome Nano beats live.

**If Chrome Nano also isn't ready:** the scrub badge reads **⚙️ Local rules** and the toast says *"Gemini Nano unavailable — used local redaction rules instead. Raw note was NOT sent to the cloud."* Narrate exactly that — the privacy guarantee still holds.

**If cloud calls fail (App Check / quota / network):** Cluster & Rank, Work Order, and Summarize fall back to deterministic local rules with a toast and a **⚙️ Local rules** badge. The demo still completes; narrate "and in production this step is Gemini in the cloud" only if the badge shows ☁️.

---

## Unverified items

These were **not** confirmed end-to-end when this script was written (Nov 27, 2026):

1. ⚠️ **Pixel 10 not yet connected** — Gemini Nano **Ready**, On-Device triage, offline queue → sync from the physical phone are untested on hardware (the app built and ran only on the emulator, where Nano is *Unavailable*).
2. ⚠️ **Photo → severity ≥ 4** on Nano is model-dependent; test your chosen photo. Alternative: lower `auto_escalate_min_severity` to `3` (or `2`) in Remote Config and publish **≥ 5 minutes before** (the app caches fetches for 300 s) — and then narrate that you tuned it.
3. ⚠️ **Android cloud escalation** needs the Android App Check debug token registered in the console.
4. ⚠️ **Firestore indexes/rules** (`firestore.indexes.json`, `firestore.rules`) must be deployed (`firebase deploy --only firestore:indexes,firestore:rules`) or feed queries show a "requires an index" error.
5. ⚠️ **Chrome Nano** download/flag on Kevin's laptop.
6. ⚠️ **Hosted site cloud AI** requires a reCAPTCHA Enterprise key (not set); until then hosted shows **Local rules** badges for cloud steps. Record the demo from `localhost:5173`.
7. ⚠️ **Spanish summary / Est. cost on the phone** appears only after cloud escalation succeeds after reconnect.
