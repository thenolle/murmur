import { describe, expect, test } from 'bun:test'
import { emptyManifest } from '../../src/art/scan.ts'
import { ListError, addMember, createList, deleteList, myLists, openList, removeMember, updateList } from '../../src/lists/lists.ts'
import { createPost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { listPosts } from '../../src/posts/query.ts'
import { blockUser, muteUser } from '../../src/social/graph.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const art = emptyManifest()
const input = (extra: Partial<{ name: string; description: string; visibility: string }> = {}) => ({ name: 'Garden birds', description: '', visibility: 'private', ...extra })
const chirp = (body: string, visibility = 'public'): PostInput => ({
  kind: 'chirp', body, title: null, visibility, parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: []
})
const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof ListError ? error.code : 'other'
  }
  return undefined
}

function world() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

describe('lists', () => {
  test('validates, limits and edits', () => {
    const { db, a, b } = world()
    expect(codeOf(() => createList(db, a, input({ name: '  ' })))).toBe('name_invalid')
    expect(codeOf(() => createList(db, a, input({ visibility: 'secret' })))).toBe('visibility_invalid')
    const id = createList(db, a, input({ name: '  Garden   birds ' }))
    expect(myLists(db, a)).toEqual([{ id, name: 'Garden birds', visibility: 'private', members: 0 }])
    updateList(db, a, id, input({ name: 'Renamed', visibility: 'public' }))
    expect(openList(db, a, id)?.name).toBe('Renamed')
    expect(codeOf(() => updateList(db, b, id, input()))).toBe('not_found')
    for (let index = 1; index < 20; index++) createList(db, a, input({ name: `list ${index}` }))
    expect(codeOf(() => createList(db, a, input({ name: 'one too many' })))).toBe('too_many')
    deleteList(db, a, id)
    expect(openList(db, a, id)).toBeNull()
  })

  test('members: unknown, blocked, duplicates and removal', () => {
    const { db, a, b, c } = world()
    const id = createList(db, a, input())
    addMember(db, a, id, 'BRAVO')
    addMember(db, a, id, 'bravo')
    expect(openList(db, a, id)?.members.map((m) => m.handle)).toEqual(['bravo'])
    expect(codeOf(() => addMember(db, a, id, 'ghost'))).toBe('unknown_user')
    blockUser(db, c, a)
    expect(codeOf(() => addMember(db, a, id, 'charlie'))).toBe('blocked')
    expect(codeOf(() => addMember(db, b, id, 'alpha'))).toBe('not_found')
    removeMember(db, a, id, 'bravo')
    expect(openList(db, a, id)?.members).toEqual([])
  })

  test('privacy: private lists are owner only, public lists are open, blocks hide them', () => {
    const { db, a, b, c } = world()
    const priv = createList(db, a, input())
    const pub = createList(db, a, input({ name: 'Open', visibility: 'public' }))
    expect(openList(db, b, priv)).toBeNull()
    expect(openList(db, null, pub)?.isOwner).toBe(false)
    blockUser(db, a, c)
    expect(openList(db, c, pub)).toBeNull()
  })

  test('timeline shows only visible posts from members, minus muted birds, and blocks remove members', () => {
    const { db, a, b, c } = world()
    const id = createList(db, a, input())
    addMember(db, a, id, 'bravo')
    addMember(db, a, id, 'charlie')
    createPost(db, b, chirp('from bravo'))
    createPost(db, b, chirp('bravo flock only', 'flock'))
    createPost(db, c, chirp('from charlie'))
    createPost(db, a, chirp('not a member'))
    expect(listPosts(db, art, a, id, null).items.map((p) => p.body).sort()).toEqual(['from bravo', 'from charlie'])
    muteUser(db, a, c, null)
    expect(listPosts(db, art, a, id, null).items.map((p) => p.body)).toEqual(['from bravo'])
    blockUser(db, a, b)
    expect(openList(db, a, id)?.members.map((m) => m.handle)).toEqual(['charlie'])
  })
})