# Android Field App: Pixel 10 setup

Target: **Pixel 10**, debug build, Firebase AI Logic hybrid inference with Gemini Nano through AICore.

**Verified versions (Nov 26, 2026):** Firebase Android BoM **35.2.0** (`firebase-ai` 18.2.0, `firebase-firestore`
27.2.0, `firebase-auth` 25.0.0, `firebase-config` 24.0.1, `firebase-appcheck-debug` 20.1.0) plus
`firebase-ai-ondevice` **16.0.0-beta08**, which is not in the BoM yet and is pinned in `gradle/libs.versions.toml`.
AGP 9.2.1, Kotlin 2.3.21, Gradle 9.4.1 wrapper, compileSdk/targetSdk 37, **minSdk 26** (the on-device SDK requires it).
The scaffold was compiled with `./gradlew :app:assembleDebug` (JDK 17, SDK platform 37) and built a debug APK with **zero Kotlin errors or warnings**. It still needs a real run on the device.

## 1. Prerequisites
- A recent **Android Studio** (or Antigravity) with JDK 17+ and Android SDK Platform 37 installed.
- A Pixel 10 with **Developer options → USB debugging** turned on, and a recent Google Play system update so AICore is current.
- The Firebase project from the web quickstart, with AI Logic (Gemini Developer API), Firestore, Auth (Anonymous), Remote Config, and App Check enabled.

## 2. Add `google-services.json`
1. Firebase Console → ⚙ Project settings → **Your apps → Add app → Android**.
2. Package name: **`dev.roadguard.hybrid`**. You can skip the SHA-1 for now (you only need it later for Google Sign-In or Play Integrity).
3. Download **`google-services.json`** to **`android/app/google-services.json`**.
   It's in `.gitignore`. **Don't commit it.**

## 3. Open, sync, run
1. Android Studio → **Open** → select the `android/` folder → let Gradle sync.
2. Plug in the Pixel 10 → select it → **Run ▶** (the `debug` variant).

## 4. Register the App Check debug token (one time per device + install)
`RoadGuardApp.kt` installs `DebugAppCheckProviderFactory` in debug builds.
1. Launch the app, then open Logcat and filter by **`DebugAppCheckProvider`**. You'll see:
   `Enter this debug secret into the allow list in the Firebase Console for your project: 1234abcd-…`
2. Firebase Console → **Security → App Check → Apps** → your Android app → **⋮ → Manage debug tokens → Add debug token** → paste it → Save.
3. Make sure **Firebase AI Logic** shows **Enforced** under App Check → APIs.
   If AI calls fail with 401/403 or an App Check error, the token isn't registered yet.
   **Never commit the token.** A debug APK for judges will not have their device token registered;
   see the root README for what still works in that case.

## 5. Get Gemini Nano onto the device
- The **Gemini Nano** card on the main screen calls `model.onDeviceExtension?.checkStatus()`:
  - **Ready**: you're done. The app calls `warmUp()` automatically.
  - **Downloadable**: tap **Download on-device model** (`onDeviceExtension.download()` streams progress). Stay on Wi-Fi and keep the app in the foreground.
  - **Unavailable**: AICore can't serve the model yet. Triage will use the cloud fallback (`PREFER_ON_DEVICE`) and Storm Mode reports "unavailable." Check for system and Play updates, reboot, and try again. If it's still unavailable by **Fri Nov 27, 2:00 PM ET**, use Cut #4 from the plan (Chrome becomes the on-device showcase).
- The SDK never downloads Nano on its own during a request. If it isn't downloaded yet, calls fall back to the cloud or throw.
- `FirebaseAIOnDevice.checkStatus()/download()` (from `firebase-ai-ondevice`) is **deprecated**. This app uses the replacement, `GenerativeModel.onDeviceExtension`, in `firebase-ai` 18.x, the same way FriendlyMeals-Android does.

## 6. Airplane-mode demo (the money shot)
1. With Nano **Ready**, turn on **Storm Mode** in the app.
2. Swipe down → turn on **Airplane mode** (and confirm Wi-Fi is off too). The status chip turns amber: *Offline, reports queue locally*.
3. Tap **Capture hazard**. Grant camera and location the first time. GPS still works offline.
4. Within a few seconds you get a triage card with the **📱 On-Device** badge, plus the Storm passability line (ONLY_ON_DEVICE) and the **"1 queued → will sync"** chip.
5. Capture 2 more and watch the counter reach **3 queued**.
6. Turn airplane mode **off**. The chip flips to *All synced*, reports appear on the Chrome dashboard map, and flagged ones get a **☁️ Cloud escalation** (repair approach, cost range, 🇪🇸 Spanish).
7. On the dashboard, select one and click **Mark Repaired**. The phone shows **Repaired ✓**.

## 7. Troubleshooting
| Symptom | Fix |
|---|---|
| `File google-services.json is missing` | Step 2. |
| App Check / 403 on AI calls | Step 4. Register the Logcat debug token. |
| `ErrorCode.BUSY` / `PER_APP_BATTERY_USE_QUOTA_EXCEEDED` | AICore per-app quota. Wait and retry (the triage falls back to rules and escalates later). |
| On-device call fails with large photos | Photos are downscaled to 512 px (`MAX_MODEL_EDGE_PX`). Keep prompts short (<4,000 tokens total). |
| Triage never says On-Device | Nano isn't **Ready** (step 5), or the app is in the background (on-device only runs in the foreground). |
| Firestore permission denied | Deploy `firestore.rules` from the repo root and confirm Anonymous Auth is enabled. |

## 8. Sideloadable APK (for the Devpost submission)
The fastest installable build is a **debug APK**. There is no signing config in this project, so do not use `assembleRelease` for the hackathon drop.

From `android/`:

```bat
.\gradlew.bat :app:assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`. Attach that file to a GitHub Release (`v1.0-hackathon`). Judge-facing install steps, device requirements, and App Check caveats live in the root README section **Install the Android app (judges)**.

Debug builds use `DebugAppCheckProviderFactory`. Cloud AI calls on a judge's device may fail without a registered debug token; on-device Nano and local rules still work. If you later ship a *release* APK, register the app's SHA-256 with **Play Integrity** in App Check (`PlayIntegrityAppCheckProviderFactory`).
