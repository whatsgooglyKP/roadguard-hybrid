# RoadGuard Hybrid — Pre-Work Checklist (Windows laptop + Pixel 10)

For Kevin. Everything is copy/paste — nothing to edit. Do the steps in order. Repo folder: C:\Users\pinar\roadguard-hybrid. Demo deadline: Mon Nov 30, 5:00 PM ET (aim to submit by 2:00 PM).

> Open PowerShell (Start menu → type "PowerShell" → Enter). Paste each one-liner, press Enter. If a window says "close and open a NEW PowerShell", do that and paste the same line again.


## 1. Deploy the hosted dashboard (one-liner)

```powershell
irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/deploy-hosting.ps1 | iex
```

- First-time setup: if `web\.env.local` is not already on this laptop, copy `web\.env.example` to `web\.env.local` and fill in the `VITE_FIREBASE_*` values from Firebase Console → Project settings → General → Your apps → Web app. The script reads those values from the local env file (or environment variables). It fails with a clear message if they are missing and never prints them. If you already ran the local dashboard, your existing `web\.env.local` is reused.
- Checks Node first (installs Node LTS with winget only if missing), installs the Firebase CLI, pulls the latest code, and opens a browser for Firebase login only if needed (use the Google account that owns the roadguard-hybrid project).
- Builds WITHOUT any App Check debug token, then deploys Hosting + Firestore rules/indexes (all free Spark features, no billing).
- Success looks like: "https://roadguard-hybrid.web.app/ -> HTTP 200".
- Hosted site: map, live feed, Seed 20 Demo Reports, Mark Repaired, Remote Config all work. Cloud AI buttons show "Local rules" until a reCAPTCHA Enterprise key is added (optional, see section 9). Record the demo from the LOCAL site (section 2).


## 2. Run the dashboard locally (one-liner)

```powershell
irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/run-local.ps1 | iex
```

- First-time setup: copy `web\.env.example` to `web\.env.local` and fill in the `VITE_FIREBASE_*` values from Firebase Console → Project settings → General → Your apps → Web app. The script will not start without them and never prints the values. If `web\.env.local` already exists, it is left untouched.
- Checks Node, pulls the latest code, confirms web\.env.local, runs npm install, opens Chrome at http://localhost:5173 and starts the dev server. Leave the window open; Ctrl+C stops it.
- First run only (when the script has to create web\.env.local from another local .env or from environment variables): it asks for "Debug token". Paste the Web App Check debug token and press Enter. You can find it in our earlier chat, or in Firebase Console → App Check → Apps → (web app) → ⋮ → Manage debug tokens. Blank is allowed (cloud AI then falls back to Local rules).
- The token is saved only in web\.env.local on your laptop (git-ignored). It is never in the repo or this document.
- Header should say "Firebase connected". Click "Seed 20 Demo Reports" once.


## 3. Chrome on-device AI (Gemini Nano) flags

Needs desktop Chrome 139 or newer (Chrome menu ⋮ → Help → About Google Chrome shows the version and updates it) and roughly 22 GB free disk for the model. Paste each URL into the Chrome address bar and press Enter:

```
chrome://flags/#prompt-api-for-gemini-nano-multimodal-input
```

→ set to Enabled.

```
chrome://flags/#optimization-guide-on-device-model
```

→ set to "Enabled BypassPerfRequirement".

Then click the blue Relaunch button at the bottom of the flags page (Chrome restarts). Now trigger and check the model download:

1. Go back to http://localhost:5173 and click "Init On-Device AI" in the dashboard header. It shows "Downloading… NN%" and finishes as "Chrome Nano: Gemini Nano ready". This can take several minutes — do it today, not on demo day.
2. Check the model is really there: paste chrome://on-device-internals into the address bar → "Model Status" should show the Gemini Nano model as installed/ready. (Alternative: chrome://components → "Optimization Guide On Device Model" should show a version other than 0.0.0.0; click "Check for update" if it does not.)
3. Quick console test: press F12 → Console tab → paste:

```powershell
await LanguageModel.availability()
```

It should print "available" (or "downloadable"/"downloading" while it is still fetching).


## 4. Pixel 10: turn on Developer options + Wireless debugging

1. Settings → About phone → tap "Build number" 7 times → enter your PIN → "You are now a developer!".
2. Settings → System → Developer options → turn on "USB debugging" (tap Allow if asked).
3. Settings → System → Developer options → "Wireless debugging" → turn ON (tap Allow for this Wi-Fi network).
4. Keep the phone and laptop on the SAME Wi-Fi. Keep the phone unlocked and the screen on during pairing.
5. Tap the words "Wireless debugging" (not just the switch) to open its screen. You will see "Pair device with pairing code" and an "IP address & Port" line.


## 5. Connect the Pixel 10 to the laptop (one-liner)

```powershell
irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/pixel-connect.ps1 | iex
```

A menu appears. Choose 1 (Wi-Fi pairing):

1. On the phone tap "Pair device with pairing code". A popup shows an IP:port and a 6-digit code.
2. Type/paste the pairing IP:port, then the 6-digit code, into the PowerShell prompts.
3. Close the popup. Back on the "Wireless debugging" screen, read "IP address & Port" under the device name — that port is DIFFERENT from the pairing port — and enter it at "Connect IP:port".
4. It prints "adb devices". A line ending in "device" means success. (Use option 2 for a USB cable instead: use a data cable, set the USB notification to "File transfer", tap Allow on "Allow USB debugging?".)


## 6. Run the Android app on the Pixel 10 from Android Studio

1. Open Android Studio → Open → C:\Users\pinar\roadguard-hybrid\android (or it reopens automatically). Wait for Gradle sync to finish (bottom bar).
2. Make sure android\app\google-services.json exists (it is git-ignored; keep your copy there).
3. In the top toolbar, click the device dropdown (it says "Medium Phone API 37.0") and pick your Pixel 10. If it is not listed, rerun the pixel-connect one-liner. Do NOT run on the emulator for the demo — Gemini Nano is unavailable there.
4. Click the green Run ▶ button next to "app". The app opens on the phone.


## 7. Make sure Gemini Nano is Ready on the phone

- In the app, find the card "Gemini Nano (on-device)". Target: green "Ready".
- "Downloadable" → tap "Download on-device model" and wait for the progress bar to finish, then reopen the app.
- "Unavailable"/"Error" → on the phone open Play Store, search "Android AICore" and update it (also Settings → System → System update), reopen the app, wait a few minutes and check again. If it still says Unavailable, use Plan B in docs/DEMO_SCRIPT.md (Chrome becomes the on-device showcase).
- Test once online, then once in Airplane mode: tap "Capture hazard" → the triage card should show the "📱 On-Device" chip and "Queued (offline)".


## 8. Register the Android App Check debug token

The Android app needs its own debug token registered or the cloud escalation after reconnect will be rejected. With the app already run once from Android Studio, run the pixel-connect one-liner again (or paste the line from section 5) and choose option 3:

```powershell
irm https://raw.githubusercontent.com/whatsgooglyKP/roadguard-hybrid/main/scripts/pixel-connect.ps1 | iex
```

1. It reads logcat for "DebugAppCheckProvider", prints the token (only in your PowerShell window) and opens the Firebase Console App Check page: https://console.firebase.google.com/project/roadguard-hybrid/appcheck/apps
2. Console: App Check → Apps → RoadGuard Field (Android) → ⋮ → Manage debug tokens → Add debug token → paste → Save.
3. Alternative in Android Studio: open the Logcat tab → type DebugAppCheckProvider in the search box → copy the UUID from the line "Enter this debug secret into the allow list…".

> Never paste debug tokens into GitHub, screenshots you share, or the Devpost submission.


## 9. Optional: cloud AI on the hosted site

Firebase Console → App Check → Apps → web app → Register with reCAPTCHA Enterprise → create the key. Then put it in web\.env.local as VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=<site key> and rerun the deploy one-liner (section 1). Skip if you record from localhost.


## 10. Final pre-demo checklist

- Chrome 139+, both flags Enabled, "Chrome Nano: Gemini Nano ready" in the dashboard header.
- Dashboard running at http://localhost:5173 and showing "Firebase connected"; region = Greater Orlando / Central Florida; "Seed 20 Demo Reports" clicked (20 pins).
- Firebase Console tab open on Remote Config showing auto_escalate_min_severity = 4 and confidence_escalation_threshold = 0.6.
- Pixel 10: app installed via Android Studio, Nano card says Ready, opened once online (Remote Config + sign-in cached).
- Android App Check debug token registered (section 8).
- Severe hazard photo chosen and tested (triage severity 4 or 5); note pre-typed with FICTIONAL contact info only (e.g. "Sam Carter, 407-555-0100").
- Airplane mode rehearsed: ON before capture, OFF to sync; one swipe away in the notification shade.
- Fake data only. No real names/phones/addresses. No agency logos or seals on screen. Notifications off / Do Not Disturb on.
- Rehearse with a stopwatch against docs/DEMO_SCRIPT.md (target 2:50). Plan B is in that file.
- Submit a Devpost draft early; final submission due Mon Nov 30, 5:00 PM ET (aim for 2:00 PM).

Script and Plan B: https://github.com/whatsgooglyKP/roadguard-hybrid/blob/main/docs/DEMO_SCRIPT.md
