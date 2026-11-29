import { describe, expect, test } from 'bun:test'
import { AppError } from '../../src/runtime/errors.ts'
import { getPrivacy, privacyKeys, setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

describe('privacy settings', () => {
  test('start at safe defaults and persist changes', () => {
    const db = seededDb()
    const user = hatchedUser(db, 'pip')
    const before = getPrivacy(db, user)
    expect(Object.keys(before)).toEqual(privacyKeys)
    expect(before['dm.who']).toBe('flock')
    setPrivacy(db, user, { 'dm.who': 'nobody', 'find.search': 'off' })
    const after = getPrivacy(db, user)
    expect(after['dm.who']).toBe('nobody')
    expect(after['find.search']).toBe('off')
    expect(after['reply.who']).toBe(before['reply.who'])
  })

  test('rejects unknown keys and values without partial writes', () => {
    const db = seededDb()
    const user = hatchedUser(db, 'pip')
    expect(() => setPrivacy(db, user, { 'dm.who': 'nobody', nope: 'x' })).toThrow(AppError)
    expect(() => setPrivacy(db, user, { 'dm.who': 'martians' })).toThrow(AppError)
    expect(getPrivacy(db, user)['dm.who']).toBe('flock')
  })

  test('ignores stored values that are no longer valid', () => {
    const db = seededDb()
    const user = hatchedUser(db, 'pip')
    db.run("INSERT INTO privacy_settings (user_id, key, value, updated_at) VALUES (?, 'dm.who', 'stale', 1)", user)
    expect(getPrivacy(db, user)['dm.who']).toBe('flock')
  })
})