import type { Db } from '../db/database.ts'
import { randomToken, sha256Hex } from '../security/crypto.ts'
import type { AuthUser, Role, UserStatus } from './viewer.ts'

export const SESSION_TTL_MS = 30 * 86_400_000
export const SESSION_MAX_MS = 90 * 86_400_000
const TOUCH_AFTER_MS = 10 * 60_000

export interface SessionMeta {
  readonly ipHash: string | null
  readonly userAgent: string | null
}

export interface NewSession {
  readonly token: string
  readonly id: string
  readonly expiresAt: number
}

export interface FoundSession {
  readonly id: string
  readonly expiresAt: number
  readonly refreshed: boolean
  readonly user: AuthUser
}

export function hashToken(token: string): string {
  return sha256Hex(token)
}

export function createSession(db: Db, userId: string, meta: SessionMeta, now: number = Date.now()): NewSession {
  const token = randomToken(32)
  const id = hashToken(token)
  const expiresAt = now + SESSION_TTL_MS
  db.run(
    'INSERT INTO sessions (id, user_id, created_at, last_used_at, expires_at, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id,
    userId,
    now,
    now,
    expiresAt,
    meta.ipHash,
    meta.userAgent?.slice(0, 200) ?? null
  )
  return { token, id, expiresAt }
}

interface SessionRow {
  id: string
  created_at: number
  last_used_at: number
  expires_at: number
  user_id: string
  email: string
  role: Role
  status: UserStatus
}

export function findSession(db: Db, token: string, now: number = Date.now()): FoundSession | null {
  if (token.length === 0 || token.length > 128) return null
  const row = db.get<SessionRow>(
    `SELECT s.id, s.created_at, s.last_used_at, s.expires_at, u.id AS user_id, u.email, u.role, u.status
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status NOT IN ('banned', 'deleted')`,
    hashToken(token),
    now
  )
  if (!row) return null

  let expiresAt = row.expires_at
  let refreshed = false
  if (now - row.last_used_at > TOUCH_AFTER_MS) {
    const next = Math.min(now + SESSION_TTL_MS, row.created_at + SESSION_MAX_MS)
    expiresAt = Math.max(row.expires_at, next)
    refreshed = expiresAt > row.expires_at
    db.run('UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?', now, expiresAt, row.id)
  }
  return { id: row.id, expiresAt, refreshed, user: { id: row.user_id, email: row.email, role: row.role, status: row.status } }
}

export function revokeSession(db: Db, id: string, now: number = Date.now()): void {
  db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now, id)
}

export function revokeUserSessions(db: Db, userId: string, exceptId: string | null = null, now: number = Date.now()): number {
  return db.run(
    'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id != ?',
    now,
    userId,
    exceptId ?? ''
  ).changes
}

export function purgeExpired(db: Db, now: number = Date.now()): { sessions: number; oauthStates: number } {
  const sessions = db.run(
    'DELETE FROM sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)',
    now,
    now - 7 * 86_400_000
  ).changes
  const oauthStates = db.run('DELETE FROM oauth_states WHERE expires_at < ?', now).changes
  return { sessions, oauthStates }
}