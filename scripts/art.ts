import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { archetypeFor, archetypeNames } from '../src/art/archetypes.ts'
import { scanArt } from '../src/art/scan.ts'
import { slots } from '../src/art/types.ts'
import { species } from '../src/birds/data/species.ts'
import { loadConfig } from '../src/runtime/config.ts'

const dir = loadConfig().artDir
const command = Bun.argv[2]

function init(): void {
  const folders = [join(dir, 'birds', '_archetypes')]
  for (const record of species) folders.push(join(dir, 'birds', record.id))
  for (const slot of slots) folders.push(join(dir, 'cosmetics', slot))
  for (const folder of folders) mkdirSync(folder, { recursive: true })
  console.log(`Created ${folders.length} folders under ${dir}/`)
  console.log(`Body types for birds/_archetypes/: ${archetypeNames.join(', ')}`)
  console.log('Drawings: webp, avif, png or svg. Sidecars: <same-name>.json')
}

function check(): void {
  const manifest = scanArt(dir)
  const drawn = species.filter((record) => (manifest.birds.get(record.id)?.images.length ?? 0) > 0)
  const fallback = species.filter((record) => !manifest.birds.has(record.id) && manifest.archetypes.has(archetypeFor(record.family)))
  console.log(`Species with their own drawing: ${drawn.length}/${species.length}`)
  console.log(`Species using a body-type fallback: ${fallback.length}`)
  console.log(`Species with nothing yet: ${species.length - drawn.length - fallback.length}`)
  console.log(`Body types missing a fallback: ${archetypeNames.filter((name) => !manifest.archetypes.has(name)).join(', ') || 'none'}`)
  for (const slot of slots) {
    console.log(`  ${slot}: ${manifest.cosmetics.filter((item) => item.slot === slot).length} cosmetic(s)`)
  }
  for (const notice of manifest.notices) console.log(`note: ${notice}`)
  if (manifest.problems.length > 0) {
    console.error(`\n${manifest.problems.length} problem(s):`)
    for (const problem of manifest.problems) console.error(`  ${problem}`)
    process.exit(1)
  }
}

if (command === 'init') init()
else if (command === 'check') check()
else {
  console.error('Usage: bun run scripts/art.ts <init|check>')
  process.exit(1)
}