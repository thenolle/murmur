import type { ArtManifest } from '../art/scan.ts'
import { avatarForUser } from '../avatars/spec.ts'
import type { AvatarView } from '../avatars/types.ts'
import type { Db } from '../db/database.ts'

export const storyLimits = { text: 280, perDay: 30, liveMs: 24 * 3_600_000, archiveMs: 30 * 86_400_000, highlights: 10, highlightStories: 12 } as const
export const storyBackgrounds = ['sunrise', 'dusk', 'meadow', 'night', 'paper'] as const

export type StoryView = {
  id: string; text: string | null; background: string | null; audience: string; createdAt: number; expiresAt: number
  media: { id: string; kind: string; alt: string } | null
  mine: boolean; seen: boolean; reaction: string | null; viewers: number | null
}
export type TrayItem = { handle: string; name: string; avatar: AvatarView | null; unseen: boolean; mine: boolean }
type Row = { id: string; authorId: string; mediaId: string | null; text: string | null; background: string | null; audience: string; createdAt: number; expiresAt: number }

const COLUMNS = 's.id, s.author_id AS authorId, s.media_id AS mediaId, s.text, s.background, s.audience, s.created_at AS createdAt, s.expires_at AS expiresAt'

const VISIBLE = (active: boolean): string => `s.deleted_at IS NULL${active ? ' AND s.expires_at > ?' : ''} AND (
  s.author_id = ? OR (
    NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = s.author_id) OR (b.blocker_id = s.author_id AND b.blocked_id = ?))
    AND EXISTS (SELECT 1 FROM users au JOIN profiles ap ON ap.user_id = au.id WHERE au.id = s.author_id AND au.status = 'active' AND (
      (s.audience = 'public' AND ap.visibility = 'public')
      OR (s.audience IN ('public', 'flock') AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = s.author_id AND f.status = 'accepted'))
      OR (s.audience = 'close' AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = s.author_id AND f.status = 'accepted' AND f.close = 1))
    ))
  )
)`

const visibleArgs = (viewerId: string | null, now: number, active: boolean): (string | number)[] => [
  ...(active ? [now] : []), ...Array.from({ length: 5 }, () => viewerId ?? '')
]

function view(db: Db, viewerId: string | null, row: Row): StoryView {
  const mine = viewerId === row.authorId
  return {
    id: row.id, text: row.text, background: row.background, audience: row.audience, createdAt: row.createdAt, expiresAt: row.expiresAt, mine,
    media: row.mediaId === null ? null : (db.get<{ id: string; kind: string; alt: string }>("SELECT id, kind, alt_text AS alt FROM media WHERE id = ? AND status = 'ready'", row.mediaId) ?? null),
    seen: viewerId !== null && db.get('SELECT 1 AS found FROM story_views WHERE story_id = ? AND viewer_id = ?', row.id, viewerId) !== null,
    reaction: viewerId === null ? null : (db.get<{ reaction: string }>('SELECT reaction FROM story_reactions WHERE story_id = ? AND user_id = ?', row.id, viewerId)?.reaction ?? null),
    viewers: mine ? (db.get<{ n: number }>('SELECT COUNT(*) AS n FROM story_views WHERE story_id = ?', row.id)?.n ?? 0) : null
  }
}

export function getStory(db: Db, viewerId: string | null, id: string, now: number, active = true): (Row & { handle: string }) | null {
  return db.get<Row & { handle: string }>(
    `SELECT ${COLUMNS}, p.handle FROM stories s JOIN profiles p ON p.user_id = s.author_id WHERE s.id = ? AND ${VISIBLE(active)}`,
    id, ...visibleArgs(viewerId, now, active)
  )
}

export function tray(db: Db, art: ArtManifest, viewerId: string, now: number = Date.now()): TrayItem[] {
  const rows = db.all<{ id: string; handle: string; name: string; unseen: number }>(
    `SELECT p.user_id AS id, p.handle, p.display_name AS name, MAX(s.created_at) AS latest,
            SUM(NOT EXISTS (SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = ?)) AS unseen
     FROM stories s JOIN profiles p ON p.user_id = s.author_id
     WHERE (s.author_id = ? OR s.author_id IN (SELECT followee_id FROM follows WHERE follower_id = ? AND status = 'accepted'))
       AND ${VISIBLE(true)}
       AND s.author_id NOT IN (SELECT muted_id FROM mutes WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?))
     GROUP BY s.author_id ORDER BY (s.author_id = ?) DESC, unseen > 0 DESC, latest DESC LIMIT 30`,
    viewerId, viewerId, viewerId, ...visibleArgs(viewerId, now, true), viewerId, now, viewerId
  )
  return rows.map((row) => ({ handle: row.handle, name: row.name, avatar: avatarForUser(db, art, row.id), mine: row.id === viewerId, unseen: row.id !== viewerId && row.unseen > 0 }))
}

export function authorStories(db: Db, viewerId: string | null, handle: string, now: number = Date.now()): { handle: string; name: string; stories: StoryView[] } | null {
  const author = db.get<{ id: string; handle: string; name: string }>('SELECT user_id AS id, handle, display_name AS name FROM profiles WHERE handle = ?', handle.toLowerCase())
  if (!author) return null
  const rows = db.all<Row>(`SELECT ${COLUMNS} FROM stories s WHERE s.author_id = ? AND ${VISIBLE(true)} ORDER BY s.created_at`, author.id, ...visibleArgs(viewerId, now, true))
  return { handle: author.handle, name: author.name, stories: rows.map((row) => view(db, viewerId, row)) }
}

export function myStories(db: Db, userId: string, limit: number = storyLimits.highlightStories): StoryView[] {
  return db.all<Row>(`SELECT ${COLUMNS} FROM stories s WHERE s.author_id = ? AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT ?`, userId, limit).map((row) => view(db, userId, row))
}

export function viewersOf(db: Db, authorId: string, storyId: string): { handle: string; name: string; viewedAt: number; reaction: string | null }[] {
  return db.all(
    `SELECT p.handle, p.display_name AS name, v.viewed_at AS viewedAt, r.reaction
     FROM story_views v JOIN stories s ON s.id = v.story_id JOIN profiles p ON p.user_id = v.viewer_id
     LEFT JOIN story_reactions r ON r.story_id = v.story_id AND r.user_id = v.viewer_id
     WHERE v.story_id = ? AND s.author_id = ? ORDER BY v.viewed_at DESC LIMIT 200`,
    storyId, authorId
  )
}

export function listHighlights(db: Db, ownerId: string): { id: string; title: string; count: number }[] {
  return db.all(
    `SELECT h.id, h.title, (SELECT COUNT(*) FROM highlight_stories x WHERE x.highlight_id = h.id) AS count
     FROM highlights h WHERE h.user_id = ? ORDER BY h.position, h.created_at`,
    ownerId
  )
}

export function openHighlight(db: Db, viewerId: string | null, id: string, now: number = Date.now()): { id: string; title: string; handle: string; name: string; isOwner: boolean; stories: StoryView[] } | null {
  const row = db.get<{ id: string; title: string; ownerId: string; handle: string; name: string }>(
    'SELECT h.id, h.title, h.user_id AS ownerId, p.handle, p.display_name AS name FROM highlights h JOIN profiles p ON p.user_id = h.user_id WHERE h.id = ?', id
  )
  if (!row) return null
  const stories = db.all<Row>(
    `SELECT ${COLUMNS} FROM highlight_stories hs JOIN stories s ON s.id = hs.story_id
     WHERE hs.highlight_id = ? AND ${VISIBLE(false)} ORDER BY hs.position, s.created_at`,
    id, ...visibleArgs(viewerId, now, false)
  )
  return { id: row.id, title: row.title, handle: row.handle, name: row.name, isOwner: viewerId === row.ownerId, stories: stories.map((story) => view(db, viewerId, story)) }
}