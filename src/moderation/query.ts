import type { Db } from '../db/database.ts'
import { strikePoints } from './actions.ts'

export type AuditRow = { id: string; action: string; targetType: string | null; targetId: string | null; actor: string | null; createdAt: number }
export type UserFile = {
  id: string; handle: string; name: string; role: string; status: string; points: number
  limits: { kind: string; expiresAt: number | null }[]
  actions: { id: string; action: string; reason: string; createdAt: number; expiresAt: number | null; reverted: boolean; by: string | null; automated: boolean }[]
}

export function recentAudit(db: Db, limit = 40): AuditRow[] {
  return db.all<AuditRow>(
    `SELECT a.id, a.action, a.target_type AS targetType, a.target_id AS targetId, p.handle AS actor, a.created_at AS createdAt
     FROM audit_log a LEFT JOIN profiles p ON p.user_id = a.actor_id ORDER BY a.id DESC LIMIT ?`, limit
  )
}

export function userFile(db: Db, handle: string, now: number = Date.now()): UserFile | null {
  const user = db.get<{ id: string; handle: string; name: string; role: string; status: string }>(
    'SELECT p.user_id AS id, p.handle, p.display_name AS name, u.role, u.status FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.handle = ?', handle.trim().toLowerCase()
  )
  if (!user) return null
  return {
    ...user, points: strikePoints(db, user.id, now),
    limits: db.all('SELECT kind, expires_at AS expiresAt FROM user_limits WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)', user.id, now),
    actions: db.all<{ id: string; action: string; reason: string; createdAt: number; expiresAt: number | null; reverted: number; by: string | null; automated: number }>(
      `SELECT m.id, m.action, m.reason, m.created_at AS createdAt, m.expires_at AS expiresAt, m.reverted_at IS NOT NULL AS reverted, p.handle AS by, m.automated
       FROM moderation_actions m LEFT JOIN profiles p ON p.user_id = m.moderator_id WHERE m.target_user_id = ? ORDER BY m.id DESC LIMIT 100`, user.id
    ).map((row) => ({ ...row, reverted: Boolean(row.reverted), automated: Boolean(row.automated) }))
  }
}