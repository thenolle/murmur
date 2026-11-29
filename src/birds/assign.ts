import { sha256Hex } from '../security/crypto.ts'

export const markings = ['plain', 'speckled', 'barred', 'streaked', 'patched'] as const
export const eyes = ['dark', 'amber', 'hazel', 'ruby', 'pale'] as const
export const temperaments = ['bold', 'shy', 'curious', 'calm', 'mischievous', 'loyal', 'dreamy', 'scrappy', 'gentle', 'proud', 'playful', 'watchful'] as const
export const calls = ['trill', 'chirp', 'whistle', 'warble', 'chatter', 'coo', 'rattle', 'piping'] as const
export const quirks = [
  'hoards-shiny-things', 'sings-at-dawn', 'hates-rain', 'befriends-everyone', 'collects-feathers', 'naps-in-the-sun',
  'bathes-in-puddles', 'keeps-a-tidy-nest', 'leads-the-flock', 'follows-the-weather', 'loves-a-good-gossip', 'counts-everything'
] as const

export interface Individual {
  readonly index: number
  readonly seed: string
  readonly hue: number
  readonly lightness: number
  readonly markings: (typeof markings)[number]
  readonly markingDensity: number
  readonly eye: (typeof eyes)[number]
  readonly tuft: boolean
  readonly temperament: (typeof temperaments)[number]
  readonly call: (typeof calls)[number]
  readonly quirk: (typeof quirks)[number]
}

function rawIndex(userHash: string, speciesId: string, generation: number, rosterSize: number): number {
  const digest = sha256Hex(`murmur:assign:${userHash}:${speciesId}:${generation}`)
  return Number.parseInt(digest.slice(0, 8), 16) % rosterSize
}

export function birdIndex(userHash: string, speciesId: string, rosterSize: number, generation = 0): number {
  let index = rawIndex(userHash, speciesId, 0, rosterSize)
  for (let g = 1; g <= generation; g++) {
    const next = rawIndex(userHash, speciesId, g, rosterSize)
    index = next === index ? (next + 1) % rosterSize : next
  }
  return index
}

export function individualFor(speciesId: string, index: number): Individual {
  const seed = sha256Hex(`murmur:bird:${speciesId}:${index}`)
  const byte = (position: number): number => Number.parseInt(seed.slice(position * 2, position * 2 + 2), 16)
  return {
    index,
    seed,
    hue: (byte(0) % 41) - 20,
    lightness: (byte(1) % 17) - 8,
    markings: markings[byte(2) % markings.length] ?? 'plain',
    markingDensity: byte(3) % 4,
    eye: eyes[byte(4) % eyes.length] ?? 'dark',
    tuft: byte(5) % 6 === 0,
    temperament: temperaments[byte(6) % temperaments.length] ?? 'calm',
    call: calls[byte(7) % calls.length] ?? 'chirp',
    quirk: quirks[byte(8) % quirks.length] ?? 'naps-in-the-sun'
  }
}