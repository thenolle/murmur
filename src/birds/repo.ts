import type { Db } from '../db/database.ts'
import { individualFor } from './assign.ts'
import type { Individual } from './assign.ts'

export interface SpeciesSummary {
  id: string
  name: string
  scientificName: string
  family: string
  diet: string
  migration: string
}

export interface SpeciesDetail extends SpeciesSummary {
  habitats: string[]
  rosterSize: number
  regions: { id: string; presence: string }[]
}

export interface ProfileSummary {
  handle: string
  displayName: string
  speciesId: string
  speciesName: string
  birdIndex: number
  rebirths: number
  speciesChanged: boolean
  locale: string
  individual: Individual
}

interface SpeciesRow {
  id: string
  name: string
  scientificName: string
  family: string
  data: string
  rosterSize: number
}

function parseData(json: string): { diet: string; migration: string; habitats: string[] } {
  const data = JSON.parse(json) as { diet?: string; migration?: string; habitats?: string[] }
  return { diet: data.diet ?? 'omnivore', migration: data.migration ?? 'resident', habitats: data.habitats ?? [] }
}

function summarize(row: SpeciesRow): SpeciesSummary {
  const data = parseData(row.data)
  return { id: row.id, name: row.name, scientificName: row.scientificName, family: row.family, diet: data.diet, migration: data.migration }
}

const speciesSelect = `
  SELECT s.id, t.common_name AS name, s.scientific_name AS scientificName, s.family, s.data, s.roster_size AS rosterSize
  FROM species s
  JOIN species_translations t ON t.species_id = s.id AND t.locale = ?`

export function listSpecies(db: Db, locale: string): SpeciesSummary[] {
  const collator = new Intl.Collator(locale)
  return db
    .all<SpeciesRow>(`${speciesSelect} WHERE s.status = 'active'`, locale)
    .map(summarize)
    .sort((a, b) => collator.compare(a.name, b.name))
}

export function getSpeciesDetail(db: Db, id: string, locale: string): SpeciesDetail | null {
  const row = db.get<SpeciesRow>(`${speciesSelect} WHERE s.id = ? AND s.status = 'active'`, locale, id)
  if (!row) return null
  const regions = db.all<{ id: string; presence: string }>(
    'SELECT region_id AS id, presence FROM species_regions WHERE species_id = ? ORDER BY presence, region_id',
    id
  )
  return { ...summarize(row), habitats: parseData(row.data).habitats, rosterSize: row.rosterSize, regions }
}

export function speciesExists(db: Db, id: string): boolean {
  return db.get("SELECT 1 AS found FROM species WHERE id = ? AND status = 'active'", id) !== null
}

export function namePool(db: Db, speciesId: string): string[] {
  return db.all<{ name: string }>('SELECT name FROM bird_names WHERE species_id = ? ORDER BY name', speciesId).map((row) => row.name)
}

export function userHash(db: Db, userId: string): string | null {
  return db.get<{ hash: string }>('SELECT google_sub_hash AS hash FROM users WHERE id = ?', userId)?.hash ?? null
}

export function getProfileSummary(db: Db, userId: string, locale: string): ProfileSummary | null {
  const row = db.get<Omit<ProfileSummary, 'individual' | 'speciesChanged'> & { speciesChanged: number }>(
    `SELECT p.handle, p.display_name AS displayName, p.species_id AS speciesId, t.common_name AS speciesName,
            p.bird_index AS birdIndex, p.rebirth_count AS rebirths, p.species_changed AS speciesChanged, p.locale
     FROM profiles p
     JOIN species_translations t ON t.species_id = p.species_id AND t.locale = ?
     WHERE p.user_id = ?`,
    locale,
    userId
  )
  if (!row) return null
  return { ...row, speciesChanged: row.speciesChanged === 1, individual: individualFor(row.speciesId, row.birdIndex) }
}