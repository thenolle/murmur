import { describe, expect, test } from 'bun:test'
import { blockUser, followUser, relation, respondToRequest } from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { ProfileError, openProfile, updateProfile } from '../../src/social/profile.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

function setup() {
  const db = seededDb()
  return { db, owner: hatchedUser(db, 'owner'), fan: hatchedUser(db, 'fan'), stranger: hatchedUser(db, 'stranger') }
}

type Db = ReturnType<typeof seededDb>

const set = (db: Db, owner: string, visibility: string) =>
  updateProfile(db, owner, { displayName: 'Owner', bio: 'Hello there', visibility })

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof ProfileError ? error.code : 'other'
  }
  return undefined
}

describe('openProfile', () => {
  test('public profiles show fully, even signed out, and handles are case-insensitive', () => {
    const { db } = setup()
    const page = openProfile(db, null, 'OWNER', 'en')
    expect(page?.access).toBe('full')
    expect(page?.relation).toBeNull()
    expect(openProfile(db, null, 'nobody-here', 'en')).toBeNull()
  })

  test('flock profiles are limited until a follow is accepted', () => {
    const { db, owner, fan, stranger } = setup()
    set(db, owner, 'flock')

    const before = openProfile(db, stranger, 'owner', 'en')
    expect(before?.access).toBe('limited')
    expect(before?.bio).toBeNull()
    expect(before?.counts).toBeNull()

    expect(followUser(db, fan, owner)).toBe('pending')
    expect(openProfile(db, fan, 'owner', 'en')?.access).toBe('limited')

    respondToRequest(db, owner, fan, true)
    const after = openProfile(db, fan, 'owner', 'en')
    expect(after?.access).toBe('full')
    expect(after?.bio).toBe('Hello there')
  })

  test('private profiles stay limited for everyone but the owner', () => {
    const { db, owner, fan } = setup()
    set(db, owner, 'private')
    expect(openProfile(db, fan, 'owner', 'en')?.access).toBe('limited')
    const mine = openProfile(db, owner, 'owner', 'en')
    expect(mine?.isMe).toBe(true)
    expect(mine?.access).toBe('full')
  })

  test('a block hides the blocker from the blocked bird only', () => {
    const { db, owner, fan } = setup()
    blockUser(db, owner, fan)
    expect(openProfile(db, fan, 'owner', 'en')).toBeNull()
    expect(openProfile(db, owner, 'fan', 'en')?.relation?.blocked).toBe(true)
  })

  test('flock counts follow the chosen audience', () => {
    const { db, owner, fan, stranger } = setup()
    followUser(db, fan, owner)
    expect(openProfile(db, stranger, 'owner', 'en')?.counts).toEqual({ followers: 1, following: 0 })

    setPrivacy(db, owner, { 'show.flock': 'flock' })
    expect(openProfile(db, stranger, 'owner', 'en')?.counts).toBeNull()
    expect(openProfile(db, fan, 'owner', 'en')?.counts?.followers).toBe(1)

    setPrivacy(db, owner, { 'show.flock': 'me' })
    expect(openProfile(db, fan, 'owner', 'en')?.counts).toBeNull()
    expect(openProfile(db, owner, 'owner', 'en')?.counts?.followers).toBe(1)
  })
})

describe('updateProfile', () => {
  test('validates name, bio and visibility', () => {
    const { db, owner } = setup()
    expect(codeOf(() => updateProfile(db, owner, { displayName: '   ', bio: '', visibility: 'public' }))).toBe('name_invalid')
    expect(codeOf(() => updateProfile(db, owner, { displayName: 'Ok', bio: 'x'.repeat(501), visibility: 'public' }))).toBe('bio_invalid')
    expect(codeOf(() => updateProfile(db, owner, { displayName: 'Ok', bio: 'bad\u0007bell', visibility: 'public' }))).toBe('bio_invalid')
    expect(codeOf(() => updateProfile(db, owner, { displayName: 'Ok', bio: '', visibility: 'secret' }))).toBe('visibility_invalid')
  })

  test('saves, normalizes and audits', () => {
    const { db, owner } = setup()
    updateProfile(db, owner, { displayName: '  Pip   II ', bio: '  hi\r\nthere  ', visibility: 'flock' })
    const row = db.get<{ display_name: string; bio: string; visibility: string }>('SELECT display_name, bio, visibility FROM profiles WHERE user_id = ?', owner)
    expect(row).toEqual({ display_name: 'Pip II', bio: 'hi\nthere', visibility: 'flock' })
    expect(db.get("SELECT 1 AS found FROM audit_log WHERE actor_id = ? AND action = 'profile.update'", owner)).not.toBeNull()
  })

  test('going public accepts waiting requests unless approval is required', () => {
    const { db, owner, fan, stranger } = setup()
    set(db, owner, 'flock')
    followUser(db, fan, owner)
    set(db, owner, 'public')
    expect(relation(db, fan, owner).following).toBe(true)

    set(db, owner, 'flock')
    setPrivacy(db, owner, { 'follow.who': 'approval' })
    followUser(db, stranger, owner)
    set(db, owner, 'public')
    expect(relation(db, stranger, owner).pending).toBe(true)
  })
})