import type { Db } from '../db/database.ts'

export const regionName = (slug: string): string => (slug.charAt(0).toUpperCase() + slug.slice(1)).replace(/-/g, ' ')

export type RegionSummary = { slug: string; biome: string; species: number; birds: number; nests: number }
export type RegionPage = RegionSummary & {
  speciesList: { id: string; name: string }[]
  nestList: { slug: string; name: string; members: number }[]
  chatId: string | null
  joined: boolean
}

const SUMMARY = `SELECT r.id AS slug, r.biome,
  (SELECT COUNT(DISTINCT sr.species_id) FROM species_regions sr WHERE sr.region_id = r.id) AS species,
  (SELECT COUNT(*) FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.region_id = r.id AND u.status = 'active') AS birds,
  (SELECT COUNT(*) FROM nests n WHERE n.region_id = r.id AND n.deleted_at IS NULL AND n.visibility != 'private') AS nests
  FROM regions r`

export const listRegions = (db: Db): RegionSummary[] => db.all<RegionSummary>(`${SUMMARY} ORDER BY r.id`)

export function openRegion(db: Db, viewerId: string | null, slug: string): RegionPage | null {
  const row = db.get<RegionSummary>(`${SUMMARY} WHERE r.id = ?`, slug)
  if (!row) return null
  const chat = db.get<{ id: string }>("SELECT id FROM conversations WHERE kind = 'region' AND region_id = ?", slug)
  return {
    ...row,
    speciesList: db.all(
      `SELECT s.id, t.common_name AS name FROM species s JOIN species_translations t ON t.species_id = s.id AND t.locale = 'en'
       WHERE s.status = 'active' AND EXISTS (SELECT 1 FROM species_regions sr WHERE sr.species_id = s.id AND sr.region_id = ?) ORDER BY t.common_name LIMIT 200`,
      slug
    ),
    nestList: db.all(
      `SELECT n.slug, n.name, (SELECT COUNT(*) FROM nest_members m WHERE m.nest_id = n.id AND m.status = 'active') AS members
       FROM nests n WHERE n.region_id = ? AND n.deleted_at IS NULL AND n.visibility != 'private' ORDER BY members DESC, n.name LIMIT 30`,
      slug
    ),
    chatId: chat?.id ?? null,
    joined: chat !== null && viewerId !== null && db.get("SELECT 1 AS found FROM conversation_members WHERE conversation_id = ? AND user_id = ? AND status = 'active'", chat.id, viewerId) !== null
  }
}