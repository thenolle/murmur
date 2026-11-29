import { describe, expect, test } from 'bun:test'
import { newId } from '../../src/db/ids.ts'
import { createSession } from '../../src/auth/sessions.ts'
import { AccountError, deleteAccount, exportUserData } from '../../src/social/account.ts'
import { followUser } from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seededDb, seedUser } from '../helpers/db.ts'

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof AccountError ? error.code : 'other'
  }
  return undefined
}

describe('export', () => {
  test('contains the user own data and never secrets', () => {
    const db = seededDb()
    const user = hatchedUser(db, 'pip')
    const other = hatchedUser(db, 'wren')
    followUser(db, user, other)
    createSession(db, user, { ipHash: null, userAgent: 'test' })
    const hash = db.get<{ hash: string }>('SELECT google_sub_hash AS hash FROM users WHERE id = ?', user)?.hash ?? ''

    const result = exportUserData(db, user)
    const text = JSON.stringify(result)
    expect(result.format).toBe('murmur-export-1')
    expect(result.data.profile).toHaveLength(1)
    expect(result.data.following).toHaveLength(1)
    expect(result.data.sessions).toHaveLength(1)
    expect(Object.keys(result.data.sessions?.[0] as object)).not.toContain('id')
    expect(text).not.toContain(hash)
    expect(text).not.toContain('wren@')
    expect(db.get("SELECT 1 AS found FROM audit_log WHERE actor_id = ? AND action = 'account.export'", user)).not.toBeNull()
  })
})

describe('deleteAccount', () => {
  test('removes the account and everything attached, keeping other birds', () => {
    const db = seededDb()
    const user = hatchedUser(db, 'pip')
    const other = hatchedUser(db, 'wren')
    followUser(db, user, other)
    followUser(db, other, user)
    setPrivacy(db, user, { 'dm.who': 'nobody' })
    createSession(db, user, { ipHash: null, userAgent: 'test' })
    db.run('INSERT INTO feather_ledger (id, user_id, delta, balance_after, reason, created_at) VALUES (?, ?, 5, 5, ?, 1)', newId(), user, 'test')

    deleteAccount(db, user, ' PIP ')

    for (const table of ['users', 'profiles', 'follows', 'wallets', 'feather_ledger', 'sessions', 'notifications', 'privacy_settings', 'user_cosmetics']) {
      const column = table === 'users' ? 'id' : table === 'follows' ? 'follower_id' : 'user_id'
      expect(db.get(`SELECT 1 AS found FROM ${table} WHERE ${column} = ?`, user)).toBeNull()
    }
    expect(db.get('SELECT 1 AS found FROM follows WHERE follower_id = ? OR followee_id = ?', other, user)).toBeNull()
    expect(db.get('SELECT 1 AS found FROM profiles WHERE user_id = ?', other)).not.toBeNull()
    expect(db.get("SELECT 1 AS found FROM audit_log WHERE action = 'account.delete'")).not.toBeNull()
  })

  test('refuses when it should', () => {
    const db = seededDb()
    const user = hatchedUser(db, 'pip')
    expect(codeOf(() => deleteAccount(db, user, 'not-pip'))).toBe('handle_mismatch')

    db.run("INSERT INTO nests (id, slug, name, owner_id, created_at) VALUES ('n1', 'oaks', 'Oaks', ?, 1)", user)
    expect(codeOf(() => deleteAccount(db, user, 'pip'))).toBe('owns_nests')
    db.run("DELETE FROM nests WHERE id = 'n1'")

    db.run("UPDATE users SET status = 'suspended' WHERE id = ?", user)
    expect(codeOf(() => deleteAccount(db, user, 'pip'))).toBe('not_active')
    db.run("UPDATE users SET status = 'active', role = 'admin' WHERE id = ?", user)
    expect(codeOf(() => deleteAccount(db, user, 'pip'))).toBe('is_admin')

    expect(codeOf(() => deleteAccount(db, seedUser(db), 'x'))).toBe('not_found')
    expect(db.get('SELECT 1 AS found FROM users WHERE id = ?', user)).not.toBeNull()
  })
})