package dev.roadguard.hybrid.data

import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.firestore
import com.google.firebase.firestore.snapshots
import com.google.firebase.firestore.toObject
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map

/**
 * Offline-first Firestore access. Mirrors web/src/lib/reportsRepo.ts.
 *
 * Writes never await the server: in airplane mode `set()` lands in the local
 * persistent cache immediately (hasPendingWrites = true) and Firestore syncs it
 * automatically when connectivity returns. The live listener with
 * MetadataChanges.INCLUDE lets the UI show "3 queued → synced" and the
 * dashboard's "Mark Repaired" as "Repaired ✓".
 */
class ReportRepository(
    private val db: FirebaseFirestore = Firebase.firestore,
    private val auth: FirebaseAuth = Firebase.auth,
) {
    private val reports = db.collection(COLLECTION)

    val uid: String? get() = auth.currentUser?.uid

    fun newReportId(): String = reports.document().id

    /** Fire-and-forget so it works offline (the Task only completes on server ack). */
    fun submit(report: HazardReport) {
        reports.document(report.id).set(report)
            .addOnSuccessListener {
                Log.i(TAG, "Report ${report.id} acknowledged by server")
                // Flip queued → synced here, as soon as the create is acknowledged.
                // The list listener's fromCache flag is not a reliable signal — it can
                // stay true when results are served from the persistent offline cache,
                // which left reports stuck on the "Syncing…" chip.
                markSynced(report.id)
            }
            .addOnFailureListener { Log.e(TAG, "Report ${report.id} rejected", it) }
    }

    fun markSynced(id: String) {
        val ref = reports.document(id)
        // Check the local cache first so we don't overwrite a later workflow
        // state (escalated, repaired, etc.) if an escalation write already landed.
        ref.get(com.google.firebase.firestore.Source.CACHE)
            .addOnSuccessListener { snap ->
                val current = snap.getString("status")
                if (current != null && current != Status.QUEUED) {
                    Log.i(TAG, "markSynced($id) skipped; status is already $current")
                    return@addOnSuccessListener
                }
                applySynced(ref, id)
            }
            .addOnFailureListener { e ->
                Log.w(TAG, "markSynced($id): no cached doc, trying update anyway", e)
                applySynced(ref, id)
            }
    }

    private fun applySynced(ref: com.google.firebase.firestore.DocumentReference, id: String) {
        ref.update(mapOf("status" to Status.SYNCED, "syncedAtMs" to System.currentTimeMillis()))
            .addOnSuccessListener { Log.i(TAG, "Report $id marked synced") }
            .addOnFailureListener { e -> Log.e(TAG, "markSynced($id) failed", e) }
    }

    fun saveEscalation(id: String, escalation: Escalation) {
        reports.document(id).update(
            mapOf("escalation" to escalation.toMap(), "status" to Status.ESCALATED)
        )
            .addOnSuccessListener { Log.i(TAG, "Escalation saved for $id") }
            .addOnFailureListener { e -> Log.e(TAG, "saveEscalation($id) failed", e) }
    }

    data class MyReports(
        val reports: List<HazardReport> = emptyList(),
        /** Ids with local writes not yet acknowledged by the server. */
        val pendingIds: Set<String> = emptySet(),
        val fromCache: Boolean = true,
    ) {
        val pendingCount: Int get() = pendingIds.size
        val repaired: List<HazardReport> get() = reports.filter { it.status == Status.REPAIRED }
    }

    /** Emits the signed-in uid (anonymous sign-in may finish after launch). */
    fun authUid(): Flow<String?> = callbackFlow {
        val listener = FirebaseAuth.AuthStateListener { trySend(it.currentUser?.uid) }
        auth.addAuthStateListener(listener)
        awaitClose { auth.removeAuthStateListener(listener) }
    }.distinctUntilChanged()

    /** Live stream of this reporter's reports, including pending (offline) writes. */
    @OptIn(ExperimentalCoroutinesApi::class)
    fun observeMyReports(): Flow<MyReports> = authUid().flatMapLatest { me ->
        if (me == null) flowOf(MyReports()) else myReportsFor(me)
    }

    private fun myReportsFor(me: String): Flow<MyReports> {
        // MetadataChanges.INCLUDE is required so we get a follow-up snapshot when
        // hasPendingWrites / isFromCache flips, even if the document fields did not.
        return reports
            .whereEqualTo("reporterUid", me)
            .orderBy("createdAtMs", Query.Direction.DESCENDING)
            .limit(50)
            .snapshots(MetadataChanges.INCLUDE)
            .catch { e ->
                Log.e(TAG, "myReports listener failed. If this mentions a missing index, deploy firestore.indexes.json.", e)
            }
            .map { snap ->
                Log.d(
                    TAG,
                    "myReports: ${snap.size()} docs, fromCache=${snap.metadata.isFromCache}, pending=${snap.documents.count { it.metadata.hasPendingWrites() }}",
                )
                MyReports(
                    reports = snap.documents.mapNotNull { it.toObject<HazardReport>() },
                    pendingIds = snap.documents.filter { it.metadata.hasPendingWrites() }.map { it.id }.toSet(),
                    fromCache = snap.metadata.isFromCache,
                )
            }
    }

    companion object {
        const val COLLECTION = "reports"
        private const val TAG = "RoadGuard/Repo"
    }
}
