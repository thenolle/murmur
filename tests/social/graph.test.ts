import { describe, expect, test } from 'bun:test'
import {
  GraphError, addMutedWord, blockUser, followUser, listMutedWords, listPeople, muteUser, relation,
  removeFollower, respondToRequest, setClose, unfollowUser
} from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

function trio() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof GraphError ? error.code : 'other'
  }
  return undefined
}

describe('follows', () => {
  test('public profiles are followed immediately', () => {
    const { db, a, b } = trio()
    expect(followUser(db, a, b)).toBe('following')
    expect(relation(db, a, b).following).toBe(true)
    expect(relation(db, b, a).followedBy).toBe(true)
    expect(followUser(db, a, b)).toBe('following')
    unfollowUser(db, a, b)
    expect(relation(db, a, b).following).toBe(false)
  })

  test('flock profiles and approval settings create requests', () => {
    const { db, a, b, c } = trio()
    db.run("UPDATE profiles SET visibility = 'flock' WHERE user_id = ?", b)
    expect(followUser(db, a, b)).toBe('pending')
    expect(listPeople(db, b, 'requests').map((p) => p.handle)).toEqual(['alpha'])
    respondToRequest(db, b, a, true)
    expect(relation(db, a, b).following).toBe(true)
    expect(codeOf(() => respondToRequest(db, b, a, true))).toBe('no_request')

    setPrivacy(db, c, { 'follow.who': 'approval' })
    expect(followUser(db, a, c)).toBe('pending')
    respondToRequest(db, c, a, false)
    expect(relation(db, a, c).pending).toBe(false)
  })

  test('private profiles are closed, and people cannot follow themselves', () => {
    const { db, a, b } = trio()
    db.run("UPDATE profiles SET visibility = 'private' WHERE user_id = ?", b)
    expect(codeOf(() => followUser(db, a, b))).toBe('closed')
    expect(codeOf(() => followUser(db, a, a))).toBe('self')
    expect(codeOf(() => followUser(db, a, 'nobody'))).toBe('unknown_user')
  })

  test('owners can remove followers and mark close ones', () => {
    const { db, a, b } = trio()
    followUser(db, a, b)
    setClose(db, b, a, true)
    expect(relation(db, b, a).close).toBe(true)
    removeFollower(db, b, a)
    expect(relation(db, a, b).following).toBe(false)
    expect(codeOf(() => setClose(db, b, a, true))).toBe('no_request')
  })
})

describe('blocks, mutes and words', () => {
  test('blocking cuts the flock both ways and prevents refollowing', () => {
    const { db, a, b } = trio()
    followUser(db, a, b)
    followUser(db, b, a)
    muteUser(db, a, b, null)
    blockUser(db, a, b)
    expect(relation(db, a, b)).toMatchObject({ following: false, followedBy: false, blocked: true, muted: false })
    expect(relation(db, b, a).blockedBy).toBe(true)
    expect(codeOf(() => followUser(db, a, b))).toBe('blocked')
    expect(codeOf(() => followUser(db, b, a))).toBe('blocked')
  })

  test('mutes expire', () => {
    const { db, a, b } = trio()
    muteUser(db, a, b, Date.now() + 1000)
    expect(relation(db, a, b).muted).toBe(true)
    expect(relation(db, a, b, Date.now() + 5000).muted).toBe(false)
  })

  test('muted words are normalized, unique and validated', () => {
    const { db, a } = trio()
    addMutedWord(db, a, '  spoiler   alert ', false)
    addMutedWord(db, a, 'spoiler alert', true)
    expect(listMutedWords(db, a).map((w) => w.phrase)).toEqual(['spoiler alert'])
    expect(codeOf(() => addMutedWord(db, a, '   ', false))).toBe('word_invalid')
    expect(codeOf(() => addMutedWord(db, a, 'x'.repeat(81), false))).toBe('word_invalid')
  })
})