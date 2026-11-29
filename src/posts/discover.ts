import type { Db } from '../db/database.ts'
import type { Person } from '../social/graph.ts'

export type TrendingTag = { tag: string; birds: number; posts: number }

const like = (raw: string): string => raw.trim().toLowerCase().replace(/[\\%_]/g, '\\$&')

export function trendingTags(db: Db, now: number = Date.now(), limit = 10): TrendingTag[] {
  return db.all<TrendingTag>(
    `SELECT h.tag, COUNT(DISTINCT p.author_id) AS birds, COUNT(*) AS posts
     FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id JOIN posts p ON p.id = ph.post_id
     JOIN profiles ap ON ap.user_id = p.author_id
     WHERE p.created_at > ? AND p.deleted_at IS NULL AND p.state = 'visible' AND p.visibility = 'public' AND ap.visibility = 'public'
     GROUP BY h.id ORDER BY birds DESC, posts DESC, h.tag LIMIT ?`,
    now - 86_400_000, limit
  )
}

export function searchTags(db: Db, raw: string, limit = 10): string[] {
  const term = like(raw.replace(/^#/, ''))
  if (term === '') return []
  return db
    .all<{ tag: string }>(
      `SELECT h.tag FROM hashtags h WHERE h.tag LIKE ? ESCAPE '\\'
         AND EXISTS (SELECT 1 FROM post_hashtags ph JOIN posts p ON p.id = ph.post_id WHERE ph.hashtag_id = h.id AND p.visibility = 'public' AND p.deleted_at IS NULL)
       ORDER BY h.tag LIMIT ?`,
      `${term}%`, limit
    )
    .map((row) => row.tag)
}

export function searchPeople(db: Db, viewerId: string | null, raw: string, limit = 20): Person[] {
  const term = like(raw.replace(/^@/, ''))
  if (term === '') return []
  const me = viewerId ?? ''
  return db.all<Person>(
    `SELECT p.handle, p.display_name AS name FROM profiles p JOIN users u ON u.id = p.user_id
     WHERE u.status = 'active' AND p.visibility != 'private'
       AND (p.handle LIKE ? ESCAPE '\\' OR p.display_name LIKE ? ESCAPE '\\')
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ?))
       AND NOT EXISTS (SELECT 1 FROM privacy_settings s WHERE s.user_id = p.user_id AND s.key = 'find.search' AND s.value = 'off')
     ORDER BY (p.handle = ?) DESC, p.handle LIMIT ?`,
    `${term}%`, `%${term}%`, me, me, term, limit
  )
}

export function suggestedBirds(db: Db, viewerId: string, limit = 8): Person[] {
  return db.all<Person>(
    `SELECT p.handle, p.display_name AS name FROM profiles p JOIN users u ON u.id = p.user_id JOIN profiles me ON me.user_id = ?
     WHERE p.user_id != ? AND u.status = 'active' AND p.visibility != 'private'
       AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = p.user_id)
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ?))
       AND NOT EXISTS (SELECT 1 FROM privacy_settings s WHERE s.user_id = p.user_id AND s.key = 'find.suggest' AND s.value = 'off')
     ORDER BY (p.species_id = me.species_id) DESC,
              (SELECT COUNT(*) FROM follows f2 WHERE f2.followee_id = p.user_id AND f2.status = 'accepted') DESC, p.created_at DESC LIMIT ?`,
    viewerId, viewerId, viewerId, viewerId, viewerId, limit
  )
}