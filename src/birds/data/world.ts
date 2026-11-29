import type { Realm } from '../types.ts'

export const realmRegion: Record<Realm, string> = {
  PAL: 'palearctic',
  NEA: 'nearctic',
  NEO: 'neotropics',
  AFR: 'afrotropics',
  IND: 'indomalaya',
  AUS: 'australasia',
  POL: 'polar',
  SEA: 'open-sea'
}

export interface RegionRecord {
  readonly id: string
  readonly biome: string
  readonly x: number
  readonly y: number
}

export const regions: readonly RegionRecord[] = [
  { id: 'palearctic', biome: 'temperate and boreal Eurasia', x: 56, y: 24 },
  { id: 'nearctic', biome: 'temperate and boreal North America', x: 20, y: 28 },
  { id: 'neotropics', biome: 'Central and South America', x: 28, y: 64 },
  { id: 'afrotropics', biome: 'sub-Saharan Africa', x: 52, y: 60 },
  { id: 'indomalaya', biome: 'South and Southeast Asia', x: 72, y: 50 },
  { id: 'australasia', biome: 'Australia and New Zealand', x: 84, y: 76 },
  { id: 'polar', biome: 'Arctic and Antarctic', x: 50, y: 6 },
  { id: 'open-sea', biome: 'open ocean', x: 8, y: 50 }
]