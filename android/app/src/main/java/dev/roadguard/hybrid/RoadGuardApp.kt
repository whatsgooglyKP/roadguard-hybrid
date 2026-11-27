package dev.roadguard.hybrid

import android.app.Application
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.auth.auth
import com.google.firebase.firestore.firestore
import com.google.firebase.firestore.firestoreSettings
import com.google.firebase.firestore.persistentCacheSettings

/**
 * App-wide Firebase bootstrap:
 *  1. FirebaseApp (reads app/google-services.json)
 *  2. App Check — debug provider in debug builds (token printed to Logcat), Play Integrity in release.
 *     Firebase AI Logic rejects requests without a valid App Check token when enforcement is on.
 *  3. Firestore with a persistent offline cache — reports written in airplane mode are queued
 *     locally and sync automatically when the network returns.
 *  4. Anonymous Auth so security rules can require request.auth != null.
 */
class RoadGuardApp : Application() {
    override fun onCreate() {
        super.onCreate()
        FirebaseApp.initializeApp(this)

        if (BuildConfig.DEBUG) {
            // Logcat filter "DebugAppCheckProvider" → copy the token → Firebase Console >
            // Security > App Check > Apps > (your Android app) > Manage debug tokens.
            Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
        } else {
            Firebase.appCheck.installAppCheckProviderFactory(PlayIntegrityAppCheckProviderFactory.getInstance())
        }

        Firebase.firestore.firestoreSettings = firestoreSettings {
            setLocalCacheSettings(persistentCacheSettings {
                setSizeBytes(100L * 1024 * 1024) // 100 MB offline cache
            })
        }

        if (Firebase.auth.currentUser == null) {
            Firebase.auth.signInAnonymously()
                .addOnFailureListener { Log.w(TAG, "Anonymous sign-in failed (will retry when online)", it) }
        }
    }

    companion object {
        const val TAG = "RoadGuard"
    }
}
