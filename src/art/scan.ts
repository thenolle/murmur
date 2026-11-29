import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Glob } from 'bun'
import { species } from '../birds/data/species.ts'
import { v } from '../runtime/validate.ts'
import type { Schema } from '../runtime/validate.ts'
import { archetypeNames } from './archetypes.ts'
import type { Anchors } from './anchors.ts'
import { anchorNames, bodyAnchorNames, parseUnlock, rarities, slotDefaults, slots } from './types.ts'
import type { AnchorName, Rarity, Slot, UnlockRule } from './types.ts'

export const artExtensions = ['webp', 'avif', 'png', 'svg'] as const

export interface BirdArt {
  images: string[]
  anchors: Partial<Anchors>
}

export interface CosmeticArt {
  id: string
  slot: Slot
  name: string
  rarity: Rarity
  src: string
  rule: UnlockRule
  price: number | null
  speciesId: string | null
  anchor: AnchorName
  scale: number
  dx: number
  dy: number
  behind: boolean
}

export interface ArtManifest {
  birds: Map<string, BirdArt>
  archetypes: Map<string, BirdArt>
  cosmetics: CosmeticArt[]
  byId: Map<string, CosmeticArt>
  problems: string[]
  notices: string[]
  signature: string
}

export interface ArtStore {
  get(): ArtManifest
}

const anchorSchema = v.object({
  x: v.number({ min: 0, max: 100 }),
  y: v.number({ min: 0, max: 100 }),
  size: v.number({ min: 1, max: 100 })
})

const birdSidecarSchema = v.object({
  head: v.optional(anchorSchema),
  eyes: v.optional(anchorSchema),
  beak: v.optional(anchorSchema),
  neck: v.optional(anchorSchema),
  body: v.optional(anchorSchema),
  wing: v.optional(anchorSchema),
  tail: v.optional(anchorSchema),
  feet: v.optional(anchorSchema)
})

const sidecarSchema = v.object({
  name: v.optional(v.string({ min: 1, max: 60 })),
  rarity: v.optional(v.oneOf(rarities)),
  unlock: v.optional(v.string({ max: 80 })),
  price: v.optional(v.int({ min: 1, max: 10_000_000 })),
  species: v.optional(v.string({ max: 80 })),
  anchor: v.optional(v.oneOf(anchorNames)),
  scale: v.optional(v.number({ min: 0.05, max: 10 })),
  dx: v.optional(v.number({ min: -100, max: 100 })),
  dy: v.optional(v.number({ min: -100, max: 100 })),
  behind: v.optional(v.boolean())
})

type Sidecar = ReturnType<typeof sidecarSchema.parse>

function emptySidecar(): Sidecar {
  return { name: undefined, rarity: undefined, unlock: undefined, price: undefined, species: undefined, anchor: undefined, scale: undefined, dx: undefined, dy: undefined, behind: undefined }
}

const segment = /^[a-z0-9_][a-z0-9_-]*$/
const knownSpecies = new Set(species.map((record) => record.id))
const archetypeList: readonly string[] = archetypeNames

export function emptyManifest(): ArtManifest {
  return { birds: new Map(), archetypes: new Map(), cosmetics: [], byId: new Map(), problems: [], notices: [], signature: '' }
}

function readJson<T>(root: string, file: string, schema: Schema<T>, problems: string[]): T | null {
  let value: unknown
  try {
    value = JSON.parse(readFileSync(join(root, file), 'utf8'))
  } catch {
    problems.push(`${file}: not valid JSON`)
    return null
  }
  const issues: string[] = []
  const result = schema.parse(value, '$', issues)
  if (issues.length > 0) {
    problems.push(`${file}: ${issues.join('; ')}`)
    return null
  }
  return result
}

function humanize(id: string): string {
  const spaced = id.replace(/[-_]+/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export function scanArt(root: string): ArtManifest {
  const manifest = emptyManifest()
  if (!existsSync(root)) return manifest
  const { problems, notices } = manifest

  const images = new Map<string, { file: string; rank: number }>()
  const sidecars = new Map<string, string>()
  const files = [...new Glob('**/*').scanSync({ cwd: root, onlyFiles: true })].map((file) => file.replaceAll('\\', '/')).sort()
  for (const file of files) {
    const dot = file.lastIndexOf('.')
    const stem = dot < 0 ? file : file.slice(0, dot)
    const ext = dot < 0 ? '' : file.slice(dot + 1)
    if (ext === 'json') {
      sidecars.set(stem, file)
      continue
    }
    const rank = artExtensions.indexOf(ext as (typeof artExtensions)[number])
    if (rank < 0) {
      problems.push(`${file}: unsupported file type (use ${artExtensions.join(', ')} or .json)`)
      continue
    }
    const current = images.get(stem)
    if (!current || rank < current.rank) images.set(stem, { file, rank })
  }

  const claimed = new Set<string>()
  const birdAnchors = (stem: string): Partial<Anchors> => {
    const file = sidecars.get(stem)
    if (!file) return {}
    claimed.add(stem)
    const parsed = readJson(root, file, birdSidecarSchema, problems)
    const out: Partial<Anchors> = {}
    if (parsed) {
      for (const name of bodyAnchorNames) {
        const value = parsed[name]
        if (value) out[name] = value
      }
    }
    return out
  }

  for (const [stem, { file }] of [...images].sort(([a], [b]) => a.localeCompare(b))) {
    const parts = stem.split('/')
    const url = `/art/${file}`
    if (!parts.every((part) => segment.test(part))) {
      problems.push(`${file}: names may only use a-z, 0-9, "-" and "_"`)
      continue
    }

    if (parts[0] === 'birds') {
      if (parts.length === 3 && parts[1] === '_archetypes') {
        const name = parts[2] ?? ''
        if (!archetypeList.includes(name)) problems.push(`${file}: unknown body type "${name}" (${archetypeNames.join(', ')})`)
        else manifest.archetypes.set(name, { images: [url], anchors: birdAnchors(stem) })
        continue
      }
      const id = parts[1] ?? ''
      if (!(parts.length === 2 || parts.length === 3) || !knownSpecies.has(id)) {
        problems.push(`${file}: no species with id "${id}"`)
        continue
      }
      const entry = manifest.birds.get(id) ?? { images: [], anchors: birdAnchors(`birds/${id}`) }
      entry.images.push(url)
      manifest.birds.set(id, entry)
      continue
    }

    if (parts[0] === 'cosmetics' && parts.length === 3) {
      const slot = parts[1] ?? ''
      const id = parts[2] ?? ''
      if (!(slots as readonly string[]).includes(slot)) {
        problems.push(`${file}: unknown slot "${slot}" (${slots.join(', ')})`)
        continue
      }
      if (manifest.byId.has(id)) {
        problems.push(`${file}: the id "${id}" is already used by another cosmetic`)
        continue
      }
      let side = emptySidecar()
      const sidecarFile = sidecars.get(stem)
      if (sidecarFile) {
        claimed.add(stem)
        const parsed = readJson(root, sidecarFile, sidecarSchema, problems)
        if (parsed === null) continue
        side = parsed
      }
      if (side.species !== undefined && !knownSpecies.has(side.species)) {
        problems.push(`${sidecarFile ?? file}: no species with id "${side.species}"`)
        continue
      }

      let rule: UnlockRule
      if (side.unlock === undefined) {
        rule = side.price !== undefined ? { type: 'shop' } : { type: 'starter' }
        if (side.price === undefined) notices.push(`${id}: no "unlock" set, so it is free for everyone`)
      } else {
        const parsed = parseUnlock(side.unlock)
        if (!parsed) {
          problems.push(`${sidecarFile ?? file}: unlock "${side.unlock}" is not starter, shop, stat:<key>>=<n> or grant:<reason>`)
          continue
        }
        rule = parsed
      }
      if (rule.type === 'shop' && side.price === undefined) {
        problems.push(`${sidecarFile ?? file}: a shop item needs a "price"`)
        continue
      }

      const defaults = slotDefaults[slot as Slot]
      const cosmetic: CosmeticArt = {
        id,
        slot: slot as Slot,
        name: side.name ?? humanize(id),
        rarity: side.rarity ?? 'common',
        src: url,
        rule,
        price: rule.type === 'shop' ? (side.price ?? null) : null,
        speciesId: side.species ?? null,
        anchor: side.anchor ?? defaults.anchor,
        scale: side.scale ?? 1,
        dx: side.dx ?? 0,
        dy: side.dy ?? 0,
        behind: side.behind ?? defaults.behind
      }
      manifest.cosmetics.push(cosmetic)
      manifest.byId.set(id, cosmetic)
      continue
    }

    problems.push(`${file}: not in a known place (birds/… or cosmetics/<slot>/…)`)
  }

  for (const [stem, file] of sidecars) {
    if (!claimed.has(stem)) problems.push(`${file}: no drawing with the same name next to it`)
  }
  for (const entry of manifest.birds.values()) {
    entry.images.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }
  const order = new Map<string, number>(slots.map((slot, index): [string, number] => [slot, index]))
  manifest.cosmetics.sort((a, b) => (order.get(a.slot) ?? 0) - (order.get(b.slot) ?? 0) || a.id.localeCompare(b.id))
  manifest.signature = new Bun.CryptoHasher('sha256').update(JSON.stringify(manifest.cosmetics)).digest('hex')
  return manifest
}

export function createArtStore(dir: string, rescanMs: number | null, onChange?: (manifest: ArtManifest) => void): ArtStore {
  let manifest = scanArt(dir)
  let scannedAt = Date.now()
  onChange?.(manifest)
  return {
    get() {
      if (rescanMs !== null && Date.now() - scannedAt >= rescanMs) {
        const next = scanArt(dir)
        scannedAt = Date.now()
        const changed = next.signature !== manifest.signature
        manifest = next
        if (changed) onChange?.(next)
      }
      return manifest
    }
  }
}