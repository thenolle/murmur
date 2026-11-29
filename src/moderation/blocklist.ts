import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { hamming } from '../media/hash.ts'
import { audit } from '../runtime/audit.ts'
import { autoLimit } from './actions.ts'
import { ModerationError } from './errors.ts'

const MATCH_DISTANCE = 5

export type BlockedItem = { phash: string; reason: string; createdAt: number }

export function findBlocked(db: Db, phash: string): string | null {
  const rows = db.all<{ phash: string; reason: string }>('SELECT phash, reason FROM media_blocklist')
  return rows.find((row) => hamming(row.phash, phash) <= MATCH_DISTANCE)?.reason ?? null
}

export function flagBlockedUpload(db: Db, userId: string, mediaId: string, now: number): void {
  db.transaction((tx) => {
    tx.run(
      "INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, source, priority, created_at) VALUES (?, NULL, 'media', ?, 'automated', 'Matched the media blocklist', 'automation', 5, ?)",
      newId(now), mediaId, now
    )
    autoLimit(tx, userId, 'no_media', 24, 'Automatic: an upload matched the media blocklist', now)
    audit(tx, { actorId: null, action: 'media.blocked', targetType: 'media', targetId: mediaId, data: { userId } }, now)
  })
}

export function listBlocked(db: Db): BlockedItem[] {
  return db.all<BlockedItem>('SELECT phash, reason, created_at AS createdAt FROM media_blocklist ORDER BY created_at DESC LIMIT 200')
}

export function removeBlocked(db: Db, actor: { id: string; role: string }, phash: string, now: number = Date.now()): void {
  if (actor.role !== 'admin') throw new ModerationError('forbidden')
  db.transaction((tx) => {
    if (tx.run('DELETE FROM media_blocklist WHERE phash = ?', phash).changes === 0) throw new ModerationError('not_found')
    audit(tx, { actorId: actor.id, action: 'mod.blocklist.remove', targetType: 'media', targetId: phash }, now)
  })
}