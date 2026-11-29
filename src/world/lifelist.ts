import type { Db } from '../db/database.ts'
import { size } from '../posts/text.ts'
import { WorldError } from './errors.ts'

export type LifeEntry = { speciesId: string; name: string; source: string; note: string; firstSeenAt: number }

const hash = (value: string): number => Number(BigInt.asUintN(32, BigInt(Bun.hash(value))))

export function lifeList(db: Db, userId: string, locale: string): { entries: LifeEntry[]; seen: number; total: number } {
  const names = `LEFT JOIN species_translations t ON t.species_id = X.species_id AND t.locale = ?
                 LEFT JOIN species_translations e ON e.species_id = X.species_id AND e.locale = 'en'`
  const entries = db.all<LifeEntry>(
    `SELECT l.species_id AS speciesId, COALESCE(t.common_name, e.common_name, l.species_id) AS name, l.source, l.note, l.first_seen_at AS firstSeenAt
     FROM life_list l ${names.replaceAll('X.', 'l.')} WHERE l.user_id = ?
     UNION ALL
     SELECT p.species_id, COALESCE(t.common_name, e.common_name, p.species_id), 'friend', '', MIN(f.created_at)
     FROM follows f JOIN profiles p ON p.user_id = f.followee_id ${names.replaceAll('X.', 'p.')}
     WHERE f.follower_id = ? AND f.status = 'accepted' AND p.species_id NOT IN (SELECT species_id FROM life_list WHERE user_id = ?)
     GROUP BY p.species_id
     ORDER BY firstSeenAt DESC`,
    locale, userId, locale, userId, userId
  )
  const total = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM species WHERE status = 'active'")?.n ?? 0
  return { entries, seen: entries.length, total }
}

export function spotSpecies(db: Db, userId: string, regionId: string, seed: string, now: number, limit = 3, source: 'migration' | 'event' = 'migration'): number {
  const candidates = db
    .all<{ id: string }>(
      `SELECT DISTINCT sr.species_id AS id FROM species_regions sr JOIN species s ON s.id = sr.species_id AND s.status = 'active'
       WHERE sr.region_id = ? AND sr.species_id NOT IN (SELECT species_id FROM life_list WHERE user_id = ?) ORDER BY sr.species_id LIMIT 300`,
      regionId, userId
    )
    .map((row) => row.id)
    .sort((a, b) => hash(`${seed}:${a}`) - hash(`${seed}:${b}`))
    .slice(0, limit)
  for (const id of candidates) {
    db.run(
      'INSERT INTO life_list (user_id, species_id, source, note, first_seen_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      userId, id, source, source === 'event' ? 'Spotted at an event' : 'Spotted on migration', now
    )
  }
  return candidates.length
}

export function setNote(db: Db, userId: string, speciesId: string, rawNote: string, now: number = Date.now()): void {
  const note = rawNote.normalize('NFC').trim()
  if (size(note) > 200 || /\p{C}/u.test(note)) throw new WorldError('bad_note')
  db.transaction((tx) => {
    if (tx.run('UPDATE life_list SET note = ? WHERE user_id = ? AND species_id = ?', note, userId, speciesId).changes > 0) return
    const friend = tx.get<{ since: number }>(
      `SELECT MIN(f.created_at) AS since FROM follows f JOIN profiles p ON p.user_id = f.followee_id
       WHERE f.follower_id = ? AND f.status = 'accepted' AND p.species_id = ?`,
      userId, speciesId
    )
    if (!friend || friend.since === null) throw new WorldError('not_found')
    tx.run("INSERT INTO life_list (user_id, species_id, source, note, first_seen_at) VALUES (?, ?, 'friend', ?, ?)", userId, speciesId, note, friend.since ?? now)
  })
}