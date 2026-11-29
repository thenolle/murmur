import { describe, expect, test } from 'bun:test'
import { species } from '../../src/birds/data/species.ts'
import { realmRegion, regions } from '../../src/birds/data/world.ts'
import { seedWorld } from '../../src/birds/seed.ts'
import { locales } from '../../src/shared/locales.ts'
import { memoryDb, seededDb } from '../helpers/db.ts'

describe('dataset', () => {
  test('ids and scientific names are unique', () => {
    expect(new Set(species.map((s) => s.id)).size).toBe(species.length)
    expect(new Set(species.map((s) => s.scientificName)).size).toBe(species.length)
  })

  test('every migration realm maps to a real region', () => {
    const ids = new Set(regions.map((region) => region.id))
    for (const record of species) {
      for (const link of record.realms) {
        expect(ids.has(realmRegion[link.from])).toBe(true)
        if (link.to !== null) expect(ids.has(realmRegion[link.to])).toBe(true)
      }
    }
  })
})

describe('seedWorld', () => {
  test('fills every table and is idempotent', () => {
    const db = memoryDb()
    expect(seedWorld(db).seeded).toBe(true)
    const count = (table: string): number => db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)?.n ?? 0
    expect(count('species')).toBe(species.length)
    expect(count('species_translations')).toBe(species.length * locales.length)
    expect(seedWorld(db).seeded).toBe(false)
    expect(count('species')).toBe(species.length)
  })

  test('gives every species a region and a deep name pool', () => {
    const db = seededDb()
    const lacking = db.all<{ id: string }>(
      `SELECT s.id FROM species s
       WHERE NOT EXISTS (SELECT 1 FROM species_regions r WHERE r.species_id = s.id)
          OR (SELECT COUNT(*) FROM bird_names n WHERE n.species_id = s.id) < 20`
    )
    expect(lacking).toEqual([])
  })
})