/**
 * 20 FICTIONAL demo reports for Greater Orlando / Central Florida.
 *
 * - Locations are public roads/intersections (no house numbers).
 * - Every resident name is invented and every phone number uses the 555-01xx
 *   range reserved for fiction, so the on-device PII scrubber has something
 *   realistic to remove in the demo. NO real resident PII.
 * - Severity, confidence, and costs are illustrative.
 * - Several reports are intentionally within ~250 m of each other so local
 *   Haversine pre-grouping + cloud clustering has duplicates to merge.
 */
import type { HazardReport, HazardType, InferenceSource, ReportStatus, RoadClass } from './types'

const REGION = 'central-florida'

/** Nov 2026 ET timestamps → epoch ms. */
const et = (isoLocal: string) => new Date(`${isoLocal}-05:00`).getTime()

interface SeedInput {
  id: string
  hazardType: HazardType
  severity: HazardReport['severity']
  summary: string
  confidence: number
  passable: boolean
  lat: number
  lng: number
  locationLabel: string
  city: string
  roadClass: RoadClass
  residentNote: string
  triageSource: InferenceSource
  status: ReportStatus
  stormMode?: boolean
  createdAt: string
  repairedAt?: string
  deviceModel?: string
}

const make = (s: SeedInput): HazardReport => ({
  id: s.id,
  regionId: REGION,
  hazardType: s.hazardType,
  severity: s.severity,
  summary: s.summary,
  confidence: s.confidence,
  passable: s.passable,
  lat: s.lat,
  lng: s.lng,
  locationLabel: s.locationLabel,
  city: s.city,
  roadClass: s.roadClass,
  residentNote: s.residentNote,
  scrubbedNote: null,
  scrubSource: null,
  thumbnailBase64: null,
  triageSource: s.triageSource,
  status: s.status,
  stormMode: s.stormMode ?? false,
  createdAtMs: et(s.createdAt),
  syncedAtMs: s.status === 'queued' ? null : et(s.createdAt) + 4 * 60_000,
  repairedAtMs: s.repairedAt ? et(s.repairedAt) : null,
  escalation: null,
  clusterId: null,
  reporterUid: null,
  deviceModel: s.deviceModel ?? 'Pixel 10',
})

export const SEED_REPORTS: HazardReport[] = [
  // ── Orlando: I-4 near Ivanhoe — 3 duplicate reports of one pothole cluster ──
  make({
    id: 'demo-001', hazardType: 'pothole', severity: 4,
    summary: 'Deep pothole in right lane of I-4 eastbound near Ivanhoe exit; tire-damage risk at speed.',
    confidence: 0.82, passable: true, lat: 28.5641, lng: -81.3742,
    locationLabel: 'I-4 EB near Ivanhoe Blvd exit', city: 'Orlando', roadClass: 'interstate',
    residentNote: 'Blew a tire here this morning. Call me back — Jordan Rivera, 407-555-0142.',
    triageSource: 'on_device', status: 'synced', createdAt: '2026-11-24T07:42:00',
  }),
  make({
    id: 'demo-002', hazardType: 'pothole', severity: 4,
    summary: 'Large pothole, right lane I-4 EB before Ivanhoe; cars swerving into middle lane.',
    confidence: 0.77, passable: true, lat: 28.5648, lng: -81.3735,
    locationLabel: 'I-4 EB approaching Ivanhoe Blvd', city: 'Orlando', roadClass: 'interstate',
    residentNote: 'Saw two cars swerve. I am Priya Natarajan, text 321-555-0187 if you need photos.',
    triageSource: 'on_device', status: 'synced', createdAt: '2026-11-24T08:05:00',
  }),
  make({
    id: 'demo-003', hazardType: 'pothole', severity: 3,
    summary: 'Pothole with exposed base course in I-4 EB right lane near Ivanhoe.',
    confidence: 0.54, passable: true, lat: 28.5636, lng: -81.3749,
    locationLabel: 'I-4 EB near Ivanhoe Blvd', city: 'Orlando', roadClass: 'interstate',
    residentNote: 'Low light, not sure how deep. — Marcus Bell (marcus.bell.demo@example.com)',
    triageSource: 'on_device', status: 'escalated', createdAt: '2026-11-24T18:31:00',
  }),
  // ── Orlando: SR-408 & Colonial Dr ──
  make({
    id: 'demo-004', hazardType: 'debris', severity: 3,
    summary: 'Tire tread and metal debris across left lane of SR-408 westbound near Crystal Lake Dr.',
    confidence: 0.88, passable: true, lat: 28.5395, lng: -81.3418,
    locationLabel: 'SR-408 WB near Crystal Lake Dr', city: 'Orlando', roadClass: 'expressway',
    residentNote: 'Debris still there at 6pm. Contact Alicia Gomez 407-555-0119.',
    triageSource: 'on_device', status: 'synced', createdAt: '2026-11-23T17:58:00',
  }),
  make({
    id: 'demo-005', hazardType: 'signal_outage', severity: 4,
    summary: 'Traffic signal dark at Colonial Dr and Mills Ave; drivers treating as four-way stop.',
    confidence: 0.91, passable: true, lat: 28.5532, lng: -81.3647,
    locationLabel: 'E Colonial Dr & N Mills Ave', city: 'Orlando', roadClass: 'arterial',
    residentNote: 'Signals out since the storm. Owner of the shop on the corner, Dana Whitfield, 407-555-0163.',
    triageSource: 'on_device', status: 'synced', stormMode: true, createdAt: '2026-11-22T21:14:00',
  }),
  make({
    id: 'demo-006', hazardType: 'pothole', severity: 2,
    summary: 'Shallow pothole cluster in curb lane of W Colonial Dr near Tampa Ave.',
    confidence: 0.86, passable: true, lat: 28.5531, lng: -81.4128,
    locationLabel: 'W Colonial Dr near N Tampa Ave', city: 'Orlando', roadClass: 'arterial',
    residentNote: 'Bus stop splash zone when it rains.',
    triageSource: 'on_device', status: 'repaired', createdAt: '2026-11-20T09:20:00', repairedAt: '2026-11-25T14:05:00',
  }),
  // ── Winter Park ──
  make({
    id: 'demo-007', hazardType: 'downed_tree', severity: 4,
    summary: 'Oak limb blocking southbound lane of Park Ave near Morse Blvd; one lane open.',
    confidence: 0.93, passable: true, lat: 28.5986, lng: -81.3509,
    locationLabel: 'S Park Ave near W Morse Blvd', city: 'Winter Park', roadClass: 'collector',
    residentNote: 'Limb came down overnight. Reported by Sam Okafor, cell 407-555-0128.',
    triageSource: 'on_device', status: 'synced', stormMode: true, createdAt: '2026-11-22T23:47:00',
  }),
  // ── Sanford ──
  make({
    id: 'demo-008', hazardType: 'flooding', severity: 3,
    summary: 'Standing water ~6 in deep across both lanes of First St near Sanford Ave after rain.',
    confidence: 0.71, passable: true, lat: 28.8114, lng: -81.2671,
    locationLabel: 'E 1st St near S Sanford Ave', city: 'Sanford', roadClass: 'collector',
    residentNote: 'Drain looks clogged with leaves. — Hannah Lee 407-555-0175',
    triageSource: 'on_device', status: 'synced', stormMode: true, createdAt: '2026-11-22T19:02:00',
  }),
  make({
    id: 'demo-009', hazardType: 'pothole', severity: 3,
    summary: 'Pothole at stop bar on Airport Blvd eastbound at Persimmon Ave.',
    confidence: 0.79, passable: true, lat: 28.7799, lng: -81.2856,
    locationLabel: 'Airport Blvd & Persimmon Ave', city: 'Sanford', roadClass: 'arterial',
    residentNote: 'Rideshare driver, hit it 3 times this week. Theo Martins 321-555-0104.',
    triageSource: 'in_cloud', status: 'synced', createdAt: '2026-11-25T06:12:00',
  }),
  // ── Kissimmee ──
  make({
    id: 'demo-010', hazardType: 'signal_outage', severity: 3,
    summary: 'Signal stuck flashing red on US-192 at Bermuda Ave; long queues westbound.',
    confidence: 0.84, passable: true, lat: 28.3046, lng: -81.4192,
    locationLabel: 'US-192 (Vine St) & Bermuda Ave', city: 'Kissimmee', roadClass: 'arterial',
    residentNote: 'Flashing since about 4pm. Rosa Delgado, 407-555-0151.',
    triageSource: 'on_device', status: 'synced', createdAt: '2026-11-25T16:40:00',
  }),
  make({
    id: 'demo-011', hazardType: 'washout', severity: 4,
    summary: 'Shoulder washout undercutting pavement edge on Shady Ln near canal culvert.',
    confidence: 0.58, passable: true, lat: 28.2867, lng: -81.4467,
    locationLabel: 'Shady Ln near canal culvert', city: 'Kissimmee', roadClass: 'local',
    residentNote: 'Edge is crumbling into the ditch. Neighbor Luis Herrera 407-555-0136 has video.',
    triageSource: 'on_device', status: 'queued', stormMode: true, createdAt: '2026-11-26T08:10:00',
  }),
  // ── Eustis ──
  make({
    id: 'demo-012', hazardType: 'sinkhole', severity: 5,
    summary: 'Circular depression ~4 ft wide opening in northbound lane of Bay St; road unsafe.',
    confidence: 0.66, passable: false, lat: 28.8540, lng: -81.6854,
    locationLabel: 'Bay St near E Orange Ave', city: 'Eustis', roadClass: 'collector',
    residentNote: 'It got bigger since yesterday!! Please call Kelsey Monroe 352-555-0190 asap.',
    triageSource: 'on_device', status: 'escalated', createdAt: '2026-11-25T07:55:00',
  }),
  make({
    id: 'demo-013', hazardType: 'sinkhole', severity: 4,
    summary: 'Pavement sagging with fresh cracks in Bay St northbound lane; possible sinkhole forming.',
    confidence: 0.61, passable: false, lat: 28.8546, lng: -81.6851,
    locationLabel: 'Bay St near E Orange Ave', city: 'Eustis', roadClass: 'collector',
    residentNote: 'Walking my dog and noticed the dip. Ben Carter, 352-555-0112.',
    triageSource: 'on_device', status: 'queued', createdAt: '2026-11-25T08:20:00',
  }),
  // ── Tavares ──
  make({
    id: 'demo-014', hazardType: 'flooding', severity: 4,
    summary: 'Water over roadway on US-441 frontage near Dead River Rd; low cars stalling.',
    confidence: 0.74, passable: false, lat: 28.8117, lng: -81.7398,
    locationLabel: 'US-441 frontage near Dead River Rd', city: 'Tavares', roadClass: 'arterial',
    residentNote: 'A sedan stalled out here. Witness: Grace Kim 352-555-0147.',
    triageSource: 'on_device', status: 'synced', stormMode: true, createdAt: '2026-11-22T20:25:00',
  }),
  // ── Mount Dora — 2 duplicate washout reports ──
  make({
    id: 'demo-015', hazardType: 'washout', severity: 4,
    summary: 'Storm runoff washed out edge of Old US-441 near Donnelly St; lane narrowed.',
    confidence: 0.69, passable: true, lat: 28.8027, lng: -81.6440,
    locationLabel: 'Old US-441 near N Donnelly St', city: 'Mount Dora', roadClass: 'collector',
    residentNote: 'No cones yet. — Ethan Brooks 352-555-0123',
    triageSource: 'on_device', status: 'synced', stormMode: true, createdAt: '2026-11-23T06:48:00',
  }),
  make({
    id: 'demo-016', hazardType: 'washout', severity: 3,
    summary: 'Asphalt edge breaking off into ditch along Old US-441 near Donnelly St.',
    confidence: 0.55, passable: true, lat: 28.8031, lng: -81.6436,
    locationLabel: 'Old US-441 near N Donnelly St', city: 'Mount Dora', roadClass: 'collector',
    residentNote: 'Same spot my neighbor reported, still getting worse. Olivia Chen 352-555-0158.',
    triageSource: 'on_device', status: 'queued', stormMode: true, createdAt: '2026-11-23T09:15:00',
  }),
  // ── Clermont ──
  make({
    id: 'demo-017', hazardType: 'sinkhole', severity: 3,
    summary: 'Small depression near storm drain inlet on Hancock Rd southbound shoulder.',
    confidence: 0.63, passable: true, lat: 28.5530, lng: -81.7279,
    locationLabel: 'Hancock Rd near Hartwood Marsh Rd', city: 'Clermont', roadClass: 'arterial',
    residentNote: 'Might be nothing but worth a look. Noah Patel, 352-555-0139.',
    triageSource: 'in_cloud', status: 'synced', createdAt: '2026-11-24T12:30:00',
  }),
  make({
    id: 'demo-018', hazardType: 'downed_tree', severity: 2,
    summary: 'Pine branches on shoulder of SR-50 near Grand Hwy; lanes clear.',
    confidence: 0.9, passable: true, lat: 28.5492, lng: -81.7619,
    locationLabel: 'SR-50 near Grand Hwy', city: 'Clermont', roadClass: 'arterial',
    residentNote: 'Not blocking anything, just FYI.',
    triageSource: 'on_device', status: 'synced', createdAt: '2026-11-23T15:05:00',
  }),
  // ── Apopka ──
  make({
    id: 'demo-019', hazardType: 'pothole', severity: 3,
    summary: 'Pothole cluster in left-turn lane of Main St (US-441) at Park Ave.',
    confidence: 0.8, passable: true, lat: 28.6766, lng: -81.5106,
    locationLabel: 'E Main St (US-441) & S Park Ave', city: 'Apopka', roadClass: 'arterial',
    residentNote: 'Turn lane is rough. Chris Walker 407-555-0171.',
    triageSource: 'on_device', status: 'synced', createdAt: '2026-11-24T10:44:00',
  }),
  make({
    id: 'demo-020', hazardType: 'washout', severity: 5,
    summary: 'Culvert failure washing out half of Ponkan Rd lane; road should be closed.',
    confidence: 0.48, passable: false, lat: 28.7253, lng: -81.5469,
    locationLabel: 'Ponkan Rd near culvert crossing', city: 'Apopka', roadClass: 'local',
    residentNote: 'No cell signal out here, sent this from airplane mode. Mia Thompson 407-555-0184.',
    triageSource: 'on_device', status: 'queued', stormMode: true, createdAt: '2026-11-26T06:30:00',
  }),
]
