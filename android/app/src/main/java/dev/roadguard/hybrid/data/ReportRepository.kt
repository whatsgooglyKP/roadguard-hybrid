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
            .addOnSuccessListener { Log.i(TAG, "Report ${report.id} acknowledged by server") }
            .addOnFailureListener { Log.e(TAG, "Report ${report.id} rejected", it) }
    }

    fun markSynced(id: String) {
        reports.document(id).update(
            mapOf("status" to Status.SYNCED, "syncedAtMs" to System.currentTimeMillis())
        )
    }

    fun saveEscalation(id: String, escalation: Escalation) {
        reports.document(id).update(
            mapOf("escalation" to escalation.toMap(), "status" to Status.ESCALATED)
        )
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
        return reports
            .whereEqualTo("reporterUid", me)
            .orderBy("createdAtMs", Query.Direction.DESCENDING)
            .limit(50)
            .snapshots(MetadataChanges.INCLUDE)
            .map { snap ->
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
