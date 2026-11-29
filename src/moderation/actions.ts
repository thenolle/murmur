import { revokeUserSessions } from '../auth/sessions.ts'
import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { cancelEvent } from '../events/service.ts'
import { deleteMessage } from '../messages/service.ts'
import { deleteNest } from '../nests/service.ts'
import { deletePost } from '../posts/create.ts'
import { size } from '../posts/text.ts'
import { audit } from '../runtime/audit.ts'
import { resolveProposal } from '../species/proposals.ts'
import { deleteStory } from '../stories/service.ts'
import { ModerationError } from './errors.ts'
import { describeTarget } from './reports.ts'

type Actor = { id: string; role: string }
type Ref = { type: string; id: string }
type Decision = { action: string; amount: number; reason: string }

const DAY = 86_400_000
const HOUR = 3_600_000
const rank = (role: string): number => (role === 'admin' ? 2 : role === 'moderator' ? 1 : 0)
const limitKinds: Record<string, string> = { limit_no_post: 'no_post', limit_no_message: 'no_message', limit_no_media: 'no_media', limit_slow_mode: 'slow_mode' }
const revertible = ['warn', 'limit', 'suspend', 'ban', 'remove']

export function strikePoints(db: Db, userId: string, now: number = Date.now()): number {
  return db.get<{ n: number }>('SELECT COALESCE(SUM(points), 0) AS n FROM strikes WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)', userId, now)?.n ?? 0
}

function record(tx: Db, who: Actor | null, userId: string, action: string, reason: string, ref: Ref | null, expiresAt: number | null, now: number): string {
  const id = newId(now)
  tx.run(
    `INSERT INTO moderation_actions (id, moderator_id, automated, target_user_id, target_type, target_id, action, reason, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, who?.id ?? null, who === null ? 1 : 0, userId, ref?.type ?? null, ref?.id ?? null, action, reason, expiresAt, now
  )
  audit(tx, { actorId: who?.id ?? null, action: `mod.${action}`, targetType: 'user', targetId: userId, data: { actionId: id, reason, automated: who === null } }, now)
  if (revertible.includes(action)) {
    tx.run("INSERT INTO notifications (id, user_id, kind, ref_type, ref_id, created_at) VALUES (?, ?, 'moderation.action', 'action', ?, ?)", newId(now), userId, id, now)
  }
  return id
}

export function autoLimit(tx: Db, userId: string, kind: 'slow_mode' | 'no_media', hours: number, reason: string, now: number): void {
  const id = record(tx, null, userId, 'limit', reason, null, now + hours * HOUR, now)
  tx.run('INSERT INTO user_limits (id, user_id, kind, action_id, reason, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', newId(now), userId, kind, id, reason, now + hours * HOUR, now)
}

function suspend(tx: Db, who: Actor | null, userId: string, days: number, reason: string, ref: Ref | null, points: number, now: number): string {
  const id = record(tx, who, userId, 'suspend', reason, ref, now + days * DAY, now)
  tx.run("UPDATE users SET status = 'suspended' WHERE id = ? AND status IN ('active', 'suspended')", userId)
  if (points > 0) addStrike(tx, userId, id, points, now)
  return id
}

function addStrike(tx: Db, userId: string, actionId: string, points: number, now: number): void {
  tx.run('INSERT INTO strikes (id, user_id, action_id, points, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)', newId(now), userId, actionId, points, now + 90 * DAY, now)
  const status = tx.get<{ status: string }>('SELECT status FROM users WHERE id = ?', userId)?.status
  if (status === 'active' && strikePoints(tx, userId, now) >= 5) suspend(tx, null, userId, 3, 'Automatic: reached 5 strike points', null, 0, now)
}

function applySanction(tx: Db, actor: Actor, userId: string, decision: Decision, ref: Ref | null, now: number): string {
  if (rank(actor.role) < 1) throw new ModerationError('forbidden')
  const target = tx.get<{ role: string; status: string }>('SELECT role, status FROM users WHERE id = ?', userId)
  if (!target || target.status === 'deleted') throw new ModerationError('not_found')
  if (rank(target.role) >= rank(actor.role)) throw new ModerationError('rank')
  const reason = decision.reason.normalize('NFC').trim()
  if (size(reason) < 3 || size(reason) > 300) throw new ModerationError('bad_input')
  const { action, amount } = decision
  if (action === 'note') return record(tx, actor, userId, 'note', reason, ref, null, now)
  if (action === 'warn') {
    const id = record(tx, actor, userId, 'warn', reason, ref, null, now)
    addStrike(tx, userId, id, 1, now)
    return id
  }
  const kind = limitKinds[action]
  if (kind !== undefined) {
    if (!Number.isInteger(amount) || amount < 1 || amount > 720) throw new ModerationError('bad_input')
    const id = record(tx, actor, userId, 'limit', reason, ref, now + amount * HOUR, now)
    tx.run('INSERT INTO user_limits (id, user_id, kind, action_id, reason, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', newId(now), userId, kind, id, reason, now + amount * HOUR, now)
    return id
  }
  if (action === 'suspend') {
    if (!Number.isInteger(amount) || amount < 1 || amount > (actor.role === 'admin' ? 30 : 7)) throw new ModerationError('bad_input')
    return suspend(tx, actor, userId, amount, reason, ref, 2, now)
  }
  if (action === 'ban') {
    if (actor.role !== 'admin') throw new ModerationError('forbidden')
    const id = record(tx, actor, userId, 'ban', reason, ref, null, now)
    tx.run("UPDATE users SET status = 'banned' WHERE id = ?", userId)
    revokeUserSessions(tx, userId, null, now)
    return id
  }
  throw new ModerationError('bad_input')
}

export function sanction(db: Db, actor: Actor, userId: string, decision: Decision, now: number = Date.now()): string {
  return db.transaction((tx) => applySanction(tx, actor, userId, decision, null, now))
}

function mediaOf(tx: Db, type: string, id: string): string[] {
  const sql =
    type === 'post' ? 'SELECT media_id AS id FROM post_media WHERE post_id = ?'
    : type === 'message' ? 'SELECT media_id AS id FROM messages WHERE id = ? AND media_id IS NOT NULL'
    : type === 'story' ? 'SELECT media_id AS id FROM stories WHERE id = ? AND media_id IS NOT NULL'
    : null
  return sql === null ? [] : tx.all<{ id: string }>(sql, id).map((row) => row.id)
}

function blocklistMedia(tx: Db, actor: Actor, type: string, id: string, reason: string, now: number): void {
  const hashes = mediaOf(tx, type, id)
    .map((mediaId) => tx.get<{ phash: string | null }>('SELECT phash FROM media WHERE id = ?', mediaId)?.phash)
    .filter((hash): hash is string => typeof hash === 'string')
  if (hashes.length === 0) throw new ModerationError('bad_input')
  for (const phash of hashes) {
    tx.run('INSERT INTO media_blocklist (phash, reason, added_by, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', phash, reason, actor.id, now)
  }
  audit(tx, { actorId: actor.id, action: 'mod.blocklist', targetType: type, targetId: id, data: { count: hashes.length } }, now)
}

function removeContent(tx: Db, actor: Actor, type: string, id: string, ownerId: string | null, rawReason: string, now: number, blocklist: boolean): string[] {
  const reason = rawReason.normalize('NFC').trim()
  if (size(reason) < 3 || size(reason) > 300) throw new ModerationError('bad_input')
  const info = describeTarget(tx, type, id, now)
  if (ownerId === null || !info.removable) throw new ModerationError('bad_input')
  const owner = tx.get<{ role: string }>('SELECT role FROM users WHERE id = ?', ownerId)
  if (!owner || rank(owner.role) >= rank(actor.role)) throw new ModerationError('rank')
  if (blocklist) blocklistMedia(tx, actor, type, id, reason, now)
  let media: string[] = []
  if (type === 'post') media = deletePost(tx, ownerId, id)
  else if (type === 'nest') deleteNest(tx, ownerId, tx.get<{ slug: string }>('SELECT slug FROM nests WHERE id = ?', id)?.slug ?? '')
  else if (type === 'event') cancelEvent(tx, actor, id, now)
  else if (type === 'message') media = deleteMessage(tx, ownerId, id, now)
  else if (type === 'story') media = deleteStory(tx, ownerId, id)
  else resolveProposal(tx, actor, id, false, reason, now)
  addStrike(tx, ownerId, record(tx, actor, ownerId, 'remove', reason, { type, id }, null, now), 1, now)
  return media
}

function closeReports(tx: Db, actor: Actor, type: string, id: string, status: 'actioned' | 'dismissed', now: number): void {
  tx.run("UPDATE reports SET status = ?, assigned_to = ?, resolved_at = ? WHERE target_type = ? AND target_id = ? AND status IN ('open', 'reviewing')", status, actor.id, now, type, id)
  audit(tx, { actorId: actor.id, action: `report.${status}`, targetType: type, targetId: id }, now)
}

export function handleReport(db: Db, actor: Actor, type: string, id: string, decision: Decision, now: number = Date.now()): string[] {
  if (rank(actor.role) < 1) throw new ModerationError('forbidden')
  return db.transaction((tx) => {
    if (tx.get("SELECT 1 AS found FROM reports WHERE target_type = ? AND target_id = ? AND status IN ('open', 'reviewing')", type, id) === null) throw new ModerationError('not_found')
    if (decision.action === 'dismiss') {
      closeReports(tx, actor, type, id, 'dismissed', now)
      return []
    }
    const owner = describeTarget(tx, type, id, now).ownerId
    let media: string[] = []
    if (decision.action === 'remove' || decision.action === 'blocklist') media = removeContent(tx, actor, type, id, owner, decision.reason, now, decision.action === 'blocklist')
    else if (owner === null) throw new ModerationError('not_found')
    else applySanction(tx, actor, owner, decision, { type, id }, now)
    closeReports(tx, actor, type, id, 'actioned', now)
    return media
  })
}

export function revertAction(tx: Db, actionId: string, now: number): void {
  const found = tx.get<{ action: string; userId: string | null; revertedAt: number | null }>(
    'SELECT action, target_user_id AS userId, reverted_at AS revertedAt FROM moderation_actions WHERE id = ?', actionId
  )
  if (!found || found.userId === null) throw new ModerationError('not_found')
  if (found.revertedAt !== null) throw new ModerationError('closed')
  if (!revertible.includes(found.action)) throw new ModerationError('bad_input')
  tx.run('UPDATE moderation_actions SET reverted_at = ? WHERE id = ?', now, actionId)
  tx.run('DELETE FROM strikes WHERE action_id = ?', actionId)
  tx.run('DELETE FROM user_limits WHERE action_id = ?', actionId)
  if (found.action === 'suspend' || found.action === 'ban') {
    tx.run(
      `UPDATE users SET status = 'active' WHERE id = ? AND status IN ('suspended', 'banned') AND NOT EXISTS (
         SELECT 1 FROM moderation_actions m WHERE m.target_user_id = users.id AND m.action IN ('suspend', 'ban') AND m.reverted_at IS NULL
           AND m.id != ? AND (m.expires_at IS NULL OR m.expires_at > ?))`,
      found.userId, actionId, now
    )
  }
}

export function restoreAction(db: Db, actor: Actor, actionId: string, now: number = Date.now()): void {
  if (rank(actor.role) < 1) throw new ModerationError('forbidden')
  db.transaction((tx) => {
    const action = tx.get<{ action: string; userId: string | null }>('SELECT action, target_user_id AS userId FROM moderation_actions WHERE id = ?', actionId)
    if (!action || action.userId === null) throw new ModerationError('not_found')
    if (action.action === 'ban' && actor.role !== 'admin') throw new ModerationError('forbidden')
    revertAction(tx, actionId, now)
    audit(tx, { actorId: actor.id, action: 'mod.restore', targetType: 'user', targetId: action.userId, data: { actionId } }, now)
  })
}

export function setRole(db: Db, actor: Actor, userId: string, role: 'user' | 'moderator', now: number = Date.now()): void {
  if (actor.role !== 'admin') throw new ModerationError('forbidden')
  db.transaction((tx) => {
    const target = tx.get<{ role: string }>("SELECT role FROM users WHERE id = ? AND status = 'active'", userId)
    if (!target) throw new ModerationError('not_found')
    if (target.role === 'admin') throw new ModerationError('rank')
    tx.run('UPDATE users SET role = ? WHERE id = ?', role, userId)
    audit(tx, { actorId: actor.id, action: 'mod.role', targetType: 'user', targetId: userId, data: { from: target.role, to: role } }, now)
  })
}

export function expireSanctions(db: Db, now: number = Date.now()): void {
  db.run('DELETE FROM user_limits WHERE expires_at IS NOT NULL AND expires_at <= ?', now)
  db.run(
    `UPDATE users SET status = 'active' WHERE status = 'suspended' AND NOT EXISTS (
       SELECT 1 FROM moderation_actions m WHERE m.target_user_id = users.id AND m.action = 'suspend' AND m.reverted_at IS NULL AND m.expires_at > ?)`,
    now
  )
}