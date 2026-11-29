import { describe, expect, test } from 'bun:test'
import { identityHash, signInWithGoogle } from '../../src/auth/users.ts'
import { AppError } from '../../src/runtime/errors.ts'
import { createKeys } from '../../src/security/crypto.ts'
import { memoryDb } from '../helpers/db.ts'

const keys = createKeys('s'.repeat(40), 'i'.repeat(40))
const claims = (sub: string, email: string) => ({ sub, email, emailVerified: true as const })
const ADMIN = 'admin@example.test'

describe('signInWithGoogle', () => {
  test('first sign-in with the admin email becomes admin, case-insensitively', () => {
    const db = memoryDb()
    const result = signInWithGoogle(db, keys, ADMIN, claims('sub-1', 'ADMIN@Example.test'))
    expect(result.created).toBe(true)
    expect(result.user.role).toBe('admin')
    expect(result.user.status).toBe('onboarding')
  })

  test('is idempotent for the same Google account', () => {
    const db = memoryDb()
    const first = signInWithGoogle(db, keys, ADMIN, claims('sub-1', 'a@example.test'))
    const second = signInWithGoogle(db, keys, ADMIN, claims('sub-1', 'a@example.test'))
    expect(second.created).toBe(false)
    expect(second.user.id).toBe(first.user.id)
  })

  test('never creates a second admin', () => {
    const db = memoryDb()
    signInWithGoogle(db, keys, ADMIN, claims('sub-1', ADMIN))
    const other = signInWithGoogle(db, keys, ADMIN, claims('sub-2', 'other@example.test'))
    expect(other.user.role).toBe('user')
  })

  test('refuses a different Google account with the same email', () => {
    const db = memoryDb()
    signInWithGoogle(db, keys, ADMIN, claims('sub-1', 'same@example.test'))
    expect(() => signInWithGoogle(db, keys, ADMIN, claims('sub-2', 'same@example.test'))).toThrow(AppError)
  })

  test('blocks banned accounts', () => {
    const db = memoryDb()
    const { user } = signInWithGoogle(db, keys, ADMIN, claims('sub-1', 'a@example.test'))
    db.run("UPDATE users SET status = 'banned' WHERE id = ?", user.id)
    expect(() => signInWithGoogle(db, keys, ADMIN, claims('sub-1', 'a@example.test'))).toThrow(AppError)
  })

  test('writes audit entries and never stores the raw Google id', () => {
    const db = memoryDb()
    signInWithGoogle(db, keys, ADMIN, claims('raw-google-sub', 'a@example.test'))
    expect(db.all('SELECT id FROM audit_log')).toHaveLength(1)
    const stored = db.get<{ google_sub_hash: string }>('SELECT google_sub_hash FROM users')
    expect(stored?.google_sub_hash).toBe(identityHash(keys, 'raw-google-sub'))
    expect(stored?.google_sub_hash).not.toContain('raw-google-sub')
  })
})