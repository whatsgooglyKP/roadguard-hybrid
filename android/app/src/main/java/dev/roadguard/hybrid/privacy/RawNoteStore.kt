package dev.roadguard.hybrid.privacy

import android.content.Context

/** On-device only. Raw resident notes are never written to Firestore. */
class RawNoteStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun save(reportId: String, rawNote: String) {
        prefs.edit().putString(reportId, rawNote).apply()
    }

    fun get(reportId: String): String? = prefs.getString(reportId, null)

    companion object {
        private const val PREFS = "roadguard_raw_notes_local_only"
    }
}
