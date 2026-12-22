/**
 * Reproducible PII-scrub benchmark.
 *   cd web && npm run benchmark:pii
 * Writes docs/pii-benchmark.json at the repo root.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runPiiBenchmark } from '../src/lib/piiBenchmark.ts'

const result = runPiiBenchmark()
const here = dirname(fileURLToPath(import.meta.url))
const outPath = resolve(here, '../../docs/pii-benchmark.json')
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n')

console.log(`PII scrub benchmark — ${result.notesTested} notes, ${result.goldPiiSpans} gold spans`)
console.log(`recall=${result.recall}  precision=${result.precision}`)
console.log(`truePositives=${result.truePositives}  falseNegatives=${result.falseNegatives}`)
console.log(`keepChecks=${result.keepChecks}  keepFailures=${result.keepFailures}`)
if (result.misses.length) {
  console.log('misses:')
  for (const m of result.misses) console.log(`  ${m.id}: still contains "${m.span}" → ${m.output}`)
} else {
  console.log('misses: none')
}
console.log(`wrote ${outPath}`)
