import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { size } from '../posts/text.ts'
import { audit } from '../runtime/audit.ts'
import { revertAction } from './actions.ts'
import { ModerationError } from './errors.ts'

export type MyAction = { id: string; action: string; reason: string; createdAt: number; expiresAt: number | null; reverted: boolean; appeal: string | null }
export type OpenAppeal = { id: string; handle: string; action: string; reason: string; body: string; createdAt: number }

const appealable = ['warn', 'limit', 'suspend', 'ban', 'remove']

export function createAppeal(db: Db, userId: string, actionId: string, rawBody: string, now: number = Date.now()): string {
  const body = rawBody.normalize('NFC').trim()
  if (size(body) < 1 || size(body) > 1000) throw new ModerationError('bad_input')
  return db.transaction((tx) => {
    const action = tx.get<{ action: string; revertedAt: number | null }>('SELECT action, reverted_at AS revertedAt FROM moderation_actions WHERE id = ? AND target_user_id = ?', actionId, userId)
    if (!action) throw new ModerationError('not_found')
    if (!appealable.includes(action.action)) throw new ModerationError('bad_input')
    if (action.revertedAt !== null) throw new ModerationError('closed')
    if (tx.get('SELECT 1 AS found FROM appeals WHERE action_id = ? AND user_id = ?', actionId, userId) !== null) throw new ModerationError('duplicate')
    const id = newId(now)
    tx.run('INSERT INTO appeals (id, action_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)', id, actionId, userId, body, now)
    return id
  })
}

export function resolveAppeal(db: Db, reviewer: { id: string; role: string }, appealId: string, overturn: boolean, rawResolution: string, now: number = Date.now()): void {
  if (reviewer.role !== 'moderator' && reviewer.role !== 'admin') throw new ModerationError('forbidden')
  const resolution = rawResolution.normalize('NFC').trim()
  if (size(resolution) > 500) throw new ModerationError('bad_input')
  db.transaction((tx) => {
    const row = tx.get<{ status: string; userId: string; actionId: string; issuer: string | null; action: string; revertedAt: number | null }>(
      `SELECT a.status, a.user_id AS userId, m.id AS actionId, m.moderator_id AS issuer, m.action, m.reverted_at AS revertedAt
       FROM appeals a JOIN moderation_actions m ON m.id = a.action_id WHERE a.id = ?`, appealId
    )
    if (!row) throw new ModerationError('not_found')
    if (row.status !== 'open') throw new ModerationError('closed')
    if (reviewer.role !== 'admin' && (row.issuer === reviewer.id || row.action === 'ban')) throw new ModerationError('forbidden')
    if (overturn && row.revertedAt === null) revertAction(tx, row.actionId, now)
    tx.run('UPDATE appeals SET status = ?, reviewer_id = ?, resolution = ?, resolved_at = ? WHERE id = ?', overturn ? 'overturned' : 'upheld', reviewer.id, resolution === '' ? null : resolution, now, appealId)
    tx.run("INSERT INTO notifications (id, user_id, kind, ref_type, ref_id, created_at) VALUES (?, ?, 'moderation.appeal', 'action', ?, ?)", newId(now), row.userId, row.actionId, now)
    audit(tx, { actorId: reviewer.id, action: overturn ? 'appeal.overturned' : 'appeal.upheld', targetType: 'user', targetId: row.userId, data: { appealId } }, now)
  })
}

export function myActions(db: Db, userId: string): MyAction[] {
  return db.all<MyAction>(
    `SELECT m.id, m.action, m.reason, m.created_at AS createdAt, m.expires_at AS expiresAt, m.reverted_at IS NOT NULL AS reverted, a.status AS appeal
     FROM moderation_actions m LEFT JOIN appeals a ON a.action_id = m.id AND a.user_id = m.target_user_id
     WHERE m.target_user_id = ? AND m.action IN ('warn', 'limit', 'suspend', 'ban', 'remove') ORDER BY m.id DESC LIMIT 50`,
    userId
  ).map((row) => ({ ...row, reverted: Boolean(row.reverted) }))
}

export function openAppeals(db: Db): OpenAppeal[] {
  return db.all<OpenAppeal>(
    `SELECT a.id, p.handle, m.action, m.reason, a.body, a.created_at AS createdAt FROM appeals a
     JOIN moderation_actions m ON m.id = a.action_id JOIN profiles p ON p.user_id = a.user_id WHERE a.status = 'open' ORDER BY a.created_at LIMIT 50`
  )
}