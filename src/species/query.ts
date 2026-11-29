import { getSpeciesDetail } from '../birds/repo.ts'
import type { SpeciesDetail } from '../birds/repo.ts'
import { pickLocale } from '../birds/locale.ts'
import type { Db } from '../db/database.ts'
import { escapeLike } from '../db/like.ts'

export type SpeciesItem = { id: string; name: string; scientificName: string; family: string }
export type SpeciesPage = SpeciesDetail & { description: string; birds: number; mine: boolean; translations: { locale: string; name: string }[] }

export function viewerLocale(db: Db, viewerId: string | null, acceptLanguage: string | null): string {
  const stored = viewerId === null ? null : db.get<{ locale: string }>('SELECT locale FROM profiles WHERE user_id = ?', viewerId)?.locale
  return stored ?? pickLocale(acceptLanguage)
}

export function searchSpecies(db: Db, locale: string, filters: { q: string; region: string | null }, page: number, size = 48): { items: SpeciesItem[]; more: boolean } {
  const term = escapeLike(filters.q)
  const pattern = term === '' ? null : `%${term}%`
  const rows = db.all<SpeciesItem>(
    `SELECT s.id, t.common_name AS name, s.scientific_name AS scientificName, s.family FROM species s
     JOIN species_translations t ON t.species_id = s.id AND t.locale = ?
     WHERE s.status = 'active'
       AND (? IS NULL OR t.common_name LIKE ? ESCAPE '\\' OR s.scientific_name LIKE ? ESCAPE '\\' OR s.family LIKE ? ESCAPE '\\')
       AND (? IS NULL OR EXISTS (SELECT 1 FROM species_regions sr WHERE sr.species_id = s.id AND sr.region_id = ?))
     ORDER BY t.common_name COLLATE NOCASE LIMIT ? OFFSET ?`,
    locale, pattern, pattern, pattern, pattern, filters.region, filters.region, size + 1, Math.max(0, page) * size
  )
  return { items: rows.slice(0, size), more: rows.length > size }
}

export function speciesPage(db: Db, viewerId: string | null, id: string, locale: string): SpeciesPage | null {
  const detail = getSpeciesDetail(db, id, locale)
  if (!detail) return null
  const description = db.get<{ description: string }>(
    "SELECT description FROM species_translations WHERE species_id = ? AND locale IN (?, 'en') ORDER BY locale = ? DESC LIMIT 1", id, locale, locale
  )?.description ?? ''
  return {
    ...detail, description,
    birds: db.get<{ n: number }>("SELECT COUNT(*) AS n FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.species_id = ? AND u.status = 'active'", id)?.n ?? 0,
    mine: viewerId !== null && db.get('SELECT 1 AS found FROM profiles WHERE user_id = ? AND species_id = ?', viewerId, id) !== null,
    translations: db.all<{ locale: string; name: string }>('SELECT locale, common_name AS name FROM species_translations WHERE species_id = ? ORDER BY locale', id)
  }
}