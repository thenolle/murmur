import type { Db } from '../db/database.ts'
import { getVisible } from '../posts/query.ts'
import type { Variant } from './ffmpeg.ts'

export type LibraryItem = { id: string; kind: string; status: string; alt: string; attached: boolean; preview: string | null }

export function library(db: Db, userId: string): LibraryItem[] {
  return db
    .all<{ id: string; kind: string; status: string; alt: string; attached: number }>(
      `SELECT m.id, m.kind, m.status, m.alt_text AS alt, (EXISTS (SELECT 1 FROM post_media pm WHERE pm.media_id = m.id) OR EXISTS (SELECT 1 FROM messages x WHERE x.media_id = m.id)) AS attached
       FROM media m WHERE m.owner_id = ? AND m.status != 'removed' ORDER BY m.created_at DESC LIMIT 100`,
      userId
    )
    .map((row) => ({
      id: row.id, kind: row.kind, status: row.status, alt: row.alt, attached: row.attached === 1,
      preview: row.status !== 'ready' ? null : row.kind === 'image' ? 'thumb' : row.kind === 'video' ? 'poster' : null
    }))
}

export function variantOf(db: Db, id: string, name: string): { key: string; variant: Variant } | null {
  const row = db.get<{ key: string | null; variants: string }>("SELECT storage_key AS key, variants FROM media WHERE id = ? AND status = 'ready'", id)
  if (!row || row.key === null) return null
  const variant = (JSON.parse(row.variants) as Variant[]).find((item) => item.name === name)
  return variant ? { key: row.key, variant } : null
}

export function canView(db: Db, viewerId: string | null, id: string): boolean {
  const row = db.get<{ ownerId: string }>("SELECT owner_id AS ownerId FROM media WHERE id = ? AND status = 'ready'", id)
  if (!row) return false
  if (viewerId === row.ownerId) return true
  const inThread = db.get(
    "SELECT 1 AS found FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id WHERE m.media_id = ? AND m.deleted_at IS NULL AND cm.user_id = ? AND cm.status = 'active'",
    id, viewerId ?? ''
  )
  if (inThread !== null) return true
  return db.all<{ id: string }>('SELECT post_id AS id FROM post_media WHERE media_id = ?', id).some((post) => getVisible(db, viewerId, post.id) !== null)
}