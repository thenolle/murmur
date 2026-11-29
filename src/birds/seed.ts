import type { Db } from '../db/database.ts'
import { sha256Hex } from '../security/crypto.ts'
import { generalNames, habitatNames } from './data/names.ts'
import { species } from './data/species.ts'
import type { SpeciesRecord } from './data/species.ts'
import { realmRegion, regions } from './data/world.ts'
import { locales } from '../shared/locales.ts'

function links(record: SpeciesRecord): string[][] {
  const result = new Map<string, string[]>()
  const add = (region: string, presence: string): void => {
    result.set(`${region}|${presence}`, [region, presence])
  }
  for (const link of record.realms) {
    if (link.to === null) add(realmRegion[link.from], 'resident')
    else {
      add(realmRegion[link.from], 'breeding')
      add(realmRegion[link.to], 'wintering')
    }
  }
  return [...result.values()]
}

function pool(record: SpeciesRecord): string[] {
  return [...new Set([...generalNames, ...record.habitats.flatMap((habitat) => habitatNames[habitat])])]
}

export function seedWorld(db: Db, now: number = Date.now()): { seeded: boolean; species: number } {
  const hash = sha256Hex(JSON.stringify({ species, regions, generalNames, habitatNames }))
  const current = db.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', 'seed.hash')
  if (current?.value === hash) return { seeded: false, species: species.length }

  db.transaction((tx) => {
    for (const region of regions) {
      tx.run(
        'INSERT INTO regions (id, slug, name_key, biome, map_x, map_y, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
        region.id, region.id, `region.${region.id}`, region.biome, region.x, region.y, now
      )
    }
    for (const record of species) {
      tx.run(
        'INSERT INTO species (id, scientific_name, family, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
        record.id, record.scientificName, record.family,
        JSON.stringify({ diet: record.diet, migration: record.migration, habitats: record.habitats }), now, now
      )
      for (const locale of locales) {
        tx.run(
          'INSERT INTO species_translations (species_id, locale, common_name) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
          record.id, locale, record.names[locale]
        )
      }
      for (const [region, presence] of links(record)) {
        tx.run('INSERT INTO species_regions (species_id, region_id, presence) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', record.id, region ?? '', presence ?? '')
      }
      for (const name of pool(record)) {
        tx.run('INSERT INTO bird_names (species_id, name) VALUES (?, ?) ON CONFLICT DO NOTHING', record.id, name)
      }
    }
    tx.run(
      'INSERT INTO meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      'seed.hash', hash, now
    )
  })
  return { seeded: true, species: species.length }
}