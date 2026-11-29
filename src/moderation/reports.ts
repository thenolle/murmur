import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { eventById } from '../events/query.ts'
import { openNest } from '../nests/query.ts'
import { getVisible } from '../posts/query.ts'
import { size } from '../posts/text.ts'
import { getStory } from '../stories/query.ts'
import { ModerationError } from './errors.ts'

export const reportReasons = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'illegal', 'impersonation', 'other']
const targetTypes = ['user', 'post', 'nest', 'event', 'proposal', 'message', 'story']
const DAY = 86_400_000

type TargetInfo = { preview: string; ownerId: string | null; removable: boolean }
export type QueueItem = { targetType: string; targetId: string; count: number; priority: number; oldest: number; reasons: string; preview: string; context: string[] }

export function describeTarget(db: Db, type: string, id: string, now: number = Date.now()): TargetInfo {
  const at = Math.trunc(now)
  const row = (sql: string) => db.get<{ preview: string; ownerId: string | null; alive: number }>(sql, id)
  const found =
    type === 'user' ? row("SELECT '@' || handle AS preview, user_id AS ownerId, 0 AS alive FROM profiles WHERE user_id = ?")
    : type === 'post' ? row('SELECT substr(body, 1, 140) AS preview, author_id AS ownerId, deleted_at IS NULL AS alive FROM posts WHERE id = ?')
    : type === 'nest' ? row('SELECT name AS preview, owner_id AS ownerId, deleted_at IS NULL AS alive FROM nests WHERE id = ?')
    : type === 'message' ? row("SELECT substr(body, 1, 140) AS preview, sender_id AS ownerId, (deleted_at IS NULL AND state != 'removed') AS alive FROM messages WHERE id = ?")
    : type === 'story' ? row("SELECT COALESCE(substr(text, 1, 140), '[media story]') AS preview, author_id AS ownerId, deleted_at IS NULL AS alive FROM stories WHERE id = ?")
    : type === 'media' ? row("SELECT kind || ' (blocked upload)' AS preview, owner_id AS ownerId, 0 AS alive FROM media WHERE id = ?")
    : type === 'event' ? row(`SELECT title AS preview, host_id AS ownerId, (status IN ('scheduled', 'live') AND ends_at > ${at}) AS alive FROM events WHERE id = ?`)
    : row("SELECT substr(payload, 1, 140) AS preview, author_id AS ownerId, status = 'open' AS alive FROM species_proposals WHERE id = ?")
  return found ? { preview: found.preview, ownerId: found.ownerId, removable: found.alive === 1 } : { preview: '(gone)', ownerId: null, removable: false }
}

function resolveTarget(tx: Db, reporter: string, type: string, raw: string, now: number): string | null {
  if (type === 'user') {
    const id = tx.get<{ id: string }>("SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.handle = ? AND u.status != 'deleted'", raw.toLowerCase())?.id
    return id !== undefined && id !== reporter ? id : null
  }
  if (type === 'post') {
    if (getVisible(tx, reporter, raw) === null) return null
    return tx.get<{ author: string }>('SELECT author_id AS author FROM posts WHERE id = ?', raw)?.author === reporter ? null : raw
  }
  if (type === 'nest') {
    const slug = tx.get<{ slug: string }>('SELECT slug FROM nests WHERE id = ? AND deleted_at IS NULL', raw)?.slug
    return slug !== undefined && openNest(tx, reporter, slug) !== null ? raw : null
  }
  if (type === 'story') {
    const story = getStory(tx, reporter, raw, now)
    return story !== null && story.authorId !== reporter ? raw : null
  }
  if (type === 'message') {
    const row = tx.get<{ sender: string | null; conversation: string }>('SELECT sender_id AS sender, conversation_id AS conversation FROM messages WHERE id = ? AND deleted_at IS NULL', raw)
    if (!row || row.sender === null || row.sender === reporter) return null
    return tx.get("SELECT 1 AS found FROM conversation_members WHERE conversation_id = ? AND user_id = ? AND status IN ('active', 'requested')", row.conversation, reporter) !== null ? raw : null
  }
  if (type === 'event') return eventById(tx, reporter, raw, now) !== null ? raw : null
  return tx.get("SELECT 1 AS found FROM species_proposals WHERE id = ? AND status = 'open'", raw) !== null ? raw : null
}

export function createReport(db: Db, reporterId: string, type: string, rawTarget: string, reason: string, rawDetails: string, now: number = Date.now()): string {
  if (!targetTypes.includes(type)) throw new ModerationError('bad_input')
  if (!reportReasons.includes(reason)) throw new ModerationError('bad_reason')
  const details = rawDetails.normalize('NFC').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim()
  if (size(details) > 500) throw new ModerationError('bad_input')
  return db.transaction((tx) => {
    if (tx.get('SELECT 1 AS found FROM profiles WHERE user_id = ?', reporterId) === null) throw new ModerationError('forbidden')
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM reports WHERE reporter_id = ? AND created_at > ?', reporterId, now - DAY)?.n ?? 0) >= 20) throw new ModerationError('too_many')
    const target = resolveTarget(tx, reporterId, type, rawTarget.trim(), now)
    if (target === null) throw new ModerationError('unknown_target')
    if (tx.get("SELECT 1 AS found FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status IN ('open', 'reviewing')", reporterId, type, target) !== null) {
      throw new ModerationError('duplicate')
    }
    const id = newId(now)
    tx.run('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, reporterId, type, target, reason, details, now)
    tx.run(
      `UPDATE reports SET priority = (SELECT COUNT(DISTINCT reporter_id) FROM reports WHERE target_type = ? AND target_id = ? AND status IN ('open', 'reviewing'))
       WHERE target_type = ? AND target_id = ? AND status IN ('open', 'reviewing')`,
      type, target, type, target
    )
    return id
  })
}

function messageContext(db: Db, id: string): string[] {
  return db
    .all<{ handle: string | null; body: string }>(
      `SELECT p.handle, m.body FROM messages m LEFT JOIN profiles p ON p.user_id = m.sender_id
       WHERE m.conversation_id = (SELECT conversation_id FROM messages WHERE id = ?) AND m.id < ? AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 3`,
      id, id
    )
    .reverse()
    .map((row) => `@${row.handle ?? 'unknown'}: ${row.body.slice(0, 140)}`)
}

export function reportQueue(db: Db, now: number = Date.now()): QueueItem[] {
  return db
    .all<Omit<QueueItem, 'preview' | 'context'>>(
      `SELECT target_type AS targetType, target_id AS targetId, COUNT(*) AS count, MAX(priority) AS priority, MIN(created_at) AS oldest, group_concat(DISTINCT reason) AS reasons
       FROM reports WHERE status IN ('open', 'reviewing') GROUP BY target_type, target_id ORDER BY priority DESC, oldest LIMIT 50`
    )
    .map((item) => ({
      ...item,
      preview: describeTarget(db, item.targetType, item.targetId, now).preview,
      context: item.targetType === 'message' ? messageContext(db, item.targetId) : []
    }))
}