/**
 * Reproducible PII-scrub benchmark. Gold labels are the substrings that must
 * disappear from the scrubber output. Precision is estimated from leftover
 * hazard wording that should survive.
 */
import { SEED_REPORTS } from '../shared/seedReports'
import { redactPiiLocally } from './pii'

export interface GoldNote {
  id: string
  text: string
  /** Exact PII spans that must be removed. */
  pii: string[]
  /** Hazard / context phrases that must survive. */
  keep: string[]
}

export const SYNTHETIC_NOTES: GoldNote[] = [
  {
    id: 'syn-01',
    text: 'Deep pothole, right lane. Call me back — Sam Carter, 407-555-0100.',
    pii: ['Sam Carter', '407-555-0100'],
    keep: ['Deep pothole', 'right lane'],
  },
  {
    id: 'syn-02',
    text: 'I am Priya Shah and my email is priya.shah.demo@example.com. Water over both lanes.',
    pii: ['Priya Shah', 'priya.shah.demo@example.com'],
    keep: ['Water over both lanes'],
  },
  {
    id: 'syn-03',
    text: 'Sinkhole opening in front of 418 Oak Street. Neighbor Luis Herrera 407-555-0136 has video.',
    pii: ['418 Oak Street', 'Luis Herrera', '407-555-0136'],
    keep: ['Sinkhole opening'],
  },
  {
    id: 'syn-04',
    text: 'Witness: Grace Kim 352-555-0147. A sedan stalled in the flood.',
    pii: ['Grace Kim', '352-555-0147'],
    keep: ['sedan stalled'],
  },
  {
    id: 'syn-05',
    text: 'Please call Kelsey Monroe 352-555-0190 asap. Depression got bigger.',
    pii: ['Kelsey Monroe', '352-555-0190'],
    keep: ['Depression got bigger'],
  },
  {
    id: 'syn-06',
    text: 'Reported by Sam Okafor, cell 407-555-0128. Oak limb blocking the lane.',
    pii: ['Sam Okafor', '407-555-0128'],
    keep: ['Oak limb'],
  },
  {
    id: 'syn-07',
    text: 'Contact Alicia Gomez at alicia.gomez.demo@example.com or 407-555-0119.',
    pii: ['Alicia Gomez', 'alicia.gomez.demo@example.com', '407-555-0119'],
    keep: ['Contact'],
  },
  {
    id: 'syn-08',
    text: 'Washout near 92 Pine Avenue after the storm. — Ethan Brooks 352-555-0123',
    pii: ['92 Pine Avenue', 'Ethan Brooks', '352-555-0123'],
    keep: ['Washout'],
  },
  {
    id: 'syn-09',
    text: 'My name is Dana Whitfield. Signals out since the storm.',
    pii: ['Dana Whitfield'],
    keep: ['Signals out'],
  },
  {
    id: 'syn-10',
    text: 'Bus stop splash zone when it rains.',
    pii: [],
    keep: ['Bus stop splash zone'],
  },
]

/** Hand-labeled gold spans taken from the fictional seed notes, not from model summaries. */
const SEED_GOLD: Record<string, { pii: string[]; keep: string[] }> = {
  'demo-001': { pii: ['Jordan Rivera', '407-555-0142'], keep: ['Blew a tire', 'this morning'] },
  'demo-002': { pii: ['Priya Natarajan', '321-555-0187'], keep: ['Saw two cars swerve'] },
  'demo-003': { pii: ['Marcus Bell', 'marcus.bell.demo@example.com'], keep: ['Low light', 'how deep'] },
  'demo-004': { pii: ['Alicia Gomez', '407-555-0119'], keep: ['Debris still there'] },
  'demo-005': { pii: ['Dana Whitfield', '407-555-0163'], keep: ['Signals out since the storm'] },
  'demo-006': { pii: [], keep: ['Bus stop splash zone'] },
  'demo-007': { pii: ['Sam Okafor', '407-555-0128'], keep: ['Limb came down overnight'] },
  'demo-008': { pii: ['Hannah Lee', '407-555-0175'], keep: ['Drain looks clogged'] },
  'demo-009': { pii: ['Theo Martins', '321-555-0104'], keep: ['Rideshare driver'] },
  'demo-010': { pii: ['Rosa Delgado', '407-555-0151'], keep: ['Flashing since about 4pm'] },
  'demo-011': { pii: ['Luis Herrera', '407-555-0136'], keep: ['Edge is crumbling'] },
  'demo-012': { pii: ['Kelsey Monroe', '352-555-0190'], keep: ['got bigger since yesterday'] },
  'demo-013': { pii: ['Ben Carter', '352-555-0112'], keep: ['Walking my dog'] },
  'demo-014': { pii: ['Grace Kim', '352-555-0147'], keep: ['sedan stalled'] },
  'demo-015': { pii: ['Ethan Brooks', '352-555-0123'], keep: ['No cones yet'] },
  'demo-016': { pii: ['Olivia Chen', '352-555-0158'], keep: ['still getting worse'] },
  'demo-017': { pii: ['Noah Patel', '352-555-0139'], keep: ['worth a look'] },
  'demo-018': { pii: [], keep: ['Not blocking anything'] },
  'demo-019': { pii: ['Chris Walker', '407-555-0171'], keep: ['Turn lane is rough'] },
  'demo-020': { pii: ['Mia Thompson', '407-555-0184'], keep: ['No cell signal'] },
}

function goldFromSeed(): GoldNote[] {
  return SEED_REPORTS.map((r) => {
    const gold = SEED_GOLD[r.id] ?? { pii: [], keep: [] }
    return { id: r.id, text: r.residentNote, pii: gold.pii, keep: gold.keep }
  })
}

export interface BenchmarkMiss {
  id: string
  span: string
  output: string
}

export interface PiiBenchmarkResult {
  generatedAt: string
  scrubber: string
  notesTested: number
  goldPiiSpans: number
  truePositives: number
  falseNegatives: number
  keepChecks: number
  keepFailures: number
  recall: number
  precision: number
  misses: BenchmarkMiss[]
  keepMisses: { id: string; phrase: string; output: string }[]
  perNote: { id: string; removed: number; output: string; missed: string[] }[]
}

export function runPiiBenchmark(): PiiBenchmarkResult {
  const notes = [...goldFromSeed(), ...SYNTHETIC_NOTES]
  let goldPiiSpans = 0
  let truePositives = 0
  let keepChecks = 0
  let keepFailures = 0
  const misses: BenchmarkMiss[] = []
  const keepMisses: { id: string; phrase: string; output: string }[] = []
  const perNote: PiiBenchmarkResult['perNote'] = []

  for (const note of notes) {
    const { text, removed } = redactPiiLocally(note.text)
    const missed: string[] = []
    for (const span of note.pii) {
      goldPiiSpans++
      if (text.includes(span)) {
        missed.push(span)
        misses.push({ id: note.id, span, output: text })
      } else {
        truePositives++
      }
    }
    for (const phrase of note.keep) {
      keepChecks++
      if (!text.toLowerCase().includes(phrase.toLowerCase())) {
        keepFailures++
        keepMisses.push({ id: note.id, phrase, output: text })
      }
    }
    perNote.push({ id: note.id, removed, output: text, missed })
  }

  const falseNegatives = goldPiiSpans - truePositives
  const recall = goldPiiSpans === 0 ? 1 : truePositives / goldPiiSpans
  // Precision: surviving keep-phrases / keep checks. A keep miss means the
  // scrubber ate hazard wording that should have stayed.
  const precision = keepChecks === 0 ? 1 : (keepChecks - keepFailures) / keepChecks

  return {
    generatedAt: new Date().toISOString(),
    scrubber: 'web/src/lib/pii.ts redactPiiLocally (deterministic local rules)',
    notesTested: notes.length,
    goldPiiSpans,
    truePositives,
    falseNegatives,
    keepChecks,
    keepFailures,
    recall: Number(recall.toFixed(4)),
    precision: Number(precision.toFixed(4)),
    misses,
    keepMisses,
    perNote,
  }
}
