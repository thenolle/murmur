import { describe, expect, test } from 'bun:test'
import {
  SESSION_MAX_MS,
  SESSION_TTL_MS,
  createSession,
  findSession,
  purgeExpired,
  revokeSession,
  revokeUserSessions
} from '../../src/auth/sessions.ts'
import { memoryDb, seedUser } from '../helpers/db.ts'

const meta = { ipHash: null, userAgent: 'test' }
const DAY = 86_400_000

describe('sessions', () => {
  test('creates and finds a session without storing the token', () => {
    const db = memoryDb()
    const user = seedUser(db)
    const session = createSession(db, user, meta, 1000)
    expect(findSession(db, session.token, 2000)?.user.id).toBe(user)
    expect(db.all<{ id: string }>('SELECT id FROM sessions').every((row) => row.id !== session.token)).toBe(true)
    expect(findSession(db, 'unknown-token', 2000)).toBeNull()
  })

  test('ignores revoked, expired and banned sessions', () => {
    const db = memoryDb()
    const user = seedUser(db)
    const a = createSession(db, user, meta, 0)
    revokeSession(db, a.id, 1)
    expect(findSession(db, a.token, 2)).toBeNull()

    const b = createSession(db, user, meta, 0)
    expect(findSession(db, b.token, SESSION_TTL_MS + 1)).toBeNull()

    const c = createSession(db, user, meta, 0)
    db.run("UPDATE users SET status = 'banned' WHERE id = ?", user)
    expect(findSession(db, c.token, 1)).toBeNull()
  })

  test('slides forward but never past the absolute cap', () => {
    const db = memoryDb()
    const user = seedUser(db)
    const session = createSession(db, user, meta, 0)
    const first = findSession(db, session.token, 29 * DAY)
    expect(first?.refreshed).toBe(true)
    for (const day of [58, 87, 100]) {
      const found = findSession(db, session.token, day * DAY)
      if (found) expect(found.expiresAt).toBeLessThanOrEqual(SESSION_MAX_MS)
    }
    expect(findSession(db, session.token, SESSION_MAX_MS + DAY)).toBeNull()
  })

  test('revokes every other session', () => {
    const db = memoryDb()
    const user = seedUser(db)
    const keep = createSession(db, user, meta, 0)
    const drop = createSession(db, user, meta, 0)
    expect(revokeUserSessions(db, user, keep.id, 1)).toBe(1)
    expect(findSession(db, keep.token, 2)).not.toBeNull()
    expect(findSession(db, drop.token, 2)).toBeNull()
  })

  test('purges old rows', () => {
    const db = memoryDb()
    const user = seedUser(db)
    createSession(db, user, meta, 0)
    db.run('INSERT INTO oauth_states (state, code_verifier, nonce, created_at, expires_at) VALUES (?, ?, ?, 0, 1)', 's', 'v', 'n')
    const removed = purgeExpired(db, SESSION_TTL_MS + 1)
    expect(removed).toEqual({ sessions: 1, oauthStates: 1 })
  })
})