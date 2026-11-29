/**
 * Firestore data access for the dashboard. Mirrors android/.../data/ReportRepository.kt.
 * Collections: reports, clusters, workOrders (see shared/types.ts).
 */
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'
import { firebase } from './firebase'
import type { Escalation, HazardCluster, HazardReport, InferenceSource, ReportStatus, WorkOrder } from '../shared/types'

export interface ReportsSnapshot {
  reports: HazardReport[]
  /** Local writes not yet acknowledged by the server (offline queue). */
  pendingWrites: number
  fromCache: boolean
}

export function subscribeReports(regionId: string | null, cb: (snap: ReportsSnapshot) => void, onError: (e: Error) => void): Unsubscribe {
  if (!firebase) return () => {}
  const base = collection(firebase.db, 'reports')
  // Single-field filter only (no composite index needed); sort newest-first on the client.
  const q = regionId ? query(base, where('regionId', '==', regionId)) : query(base)
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => {
      cb({
        reports: snap.docs
          .map((d) => ({ ...(d.data() as HazardReport), id: d.id }))
          .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)),
        pendingWrites: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        fromCache: snap.metadata.fromCache,
      })
    },
    onError,
  )
}

export async function seedReports(reports: HazardReport[], uid: string | null): Promise<void> {
  if (!firebase) return
  const batch = writeBatch(firebase.db)
  for (const r of reports) batch.set(doc(firebase.db, 'reports', r.id), { ...r, reporterUid: uid })
  await batch.commit()
}

export async function updateReport(id: string, patch: Partial<HazardReport>): Promise<void> {
  if (!firebase) return
  await updateDoc(doc(firebase.db, 'reports', id), patch)
}

export async function saveScrub(id: string, scrubbedNote: string, scrubSource: InferenceSource) {
  return updateReport(id, { scrubbedNote, scrubSource })
}

export async function saveEscalation(id: string, escalation: Escalation, status: ReportStatus = 'escalated') {
  return updateReport(id, { escalation, status })
}

/** Close the loop: the Android app listens for this and shows "Repaired ✓". */
export async function markRepaired(id: string) {
  return updateReport(id, { status: 'repaired', repairedAtMs: Date.now() })
}

export async function saveClusters(clusters: HazardCluster[]): Promise<void> {
  if (!firebase) return
  const batch = writeBatch(firebase.db)
  for (const c of clusters) {
    batch.set(doc(firebase.db, 'clusters', c.id), c)
    for (const rid of c.reportIds) batch.update(doc(firebase.db, 'reports', rid), { clusterId: c.id, status: 'clustered' })
  }
  await batch.commit()
}

export async function saveWorkOrder(wo: WorkOrder, reportIds: string[]): Promise<void> {
  if (!firebase) return
  await setDoc(doc(firebase.db, 'workOrders', wo.id), wo)
  const batch = writeBatch(firebase.db)
  for (const rid of reportIds) batch.update(doc(firebase.db, 'reports', rid), { status: 'work_order' })
  await batch.commit()
}
