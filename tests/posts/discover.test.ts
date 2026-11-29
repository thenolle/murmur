import { describe, expect, test } from 'bun:test'
import { emptyManifest } from '../../src/art/scan.ts'
import { bookmark, perch, unbookmark } from '../../src/posts/actions.ts'
import { createPost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { PostError } from '../../src/posts/errors.ts'
import { searchPeople, searchTags, suggestedBirds, trendingTags } from '../../src/posts/discover.ts'
import { bookmarkedPosts, hotPosts, searchPosts, shortPosts, tagPosts } from '../../src/posts/query.ts'
import { ftsQuery } from '../../src/posts/text.ts'
import { blockUser, followUser } from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seedPost, seededDb } from '../helpers/db.ts'

const art = emptyManifest()

const chirp = (body: string, extra: Partial<PostInput> = {}): PostInput => ({
  kind: 'chirp', body, title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: [], ...extra
})

function world() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

describe('search', () => {
  test('builds safe prefix queries', () => {
    expect(ftsQuery('Robins & "wrens" OR *')).toBe('"robins"* "wrens"* "or"*')
    expect(ftsQuery('   !!! ')).toBeNull()
  })

  test('finds posts by prefix, respecting audience and deletion', () => {
    const { db, a, b, c } = world()
    createPost(db, a, chirp('robins love seeds'))
    createPost(db, a, chirp('secret robins', { visibility: 'flock' }))
    expect(searchPosts(db, art, c, 'robin', null).items.map((p) => p.body)).toEqual(['robins love seeds'])
    expect(searchPosts(db, art, null, 'rob', null).items).toHaveLength(1)
    followUser(db, b, a)
    expect(searchPosts(db, art, b, 'robins', null).items).toHaveLength(2)
    expect(searchPosts(db, art, b, '???', null).items).toEqual([])
  })

  test('hashtag pages ignore case and hidden posts', () => {
    const { db, a, c } = world()
    createPost(db, a, chirp('hi #Seeds'))
    createPost(db, a, chirp('hidden #seeds', { visibility: 'flock' }))
    expect(tagPosts(db, art, c, 'SEEDS', null).items.map((p) => p.body)).toEqual(['hi #Seeds'])
  })

  test('people and tag search honour privacy', () => {
    const { db, a, b, c } = world()
    createPost(db, a, chirp('#nesting'))
    expect(searchTags(db, '#nest')).toEqual(['nesting'])
    expect(searchPeople(db, c, 'alp').map((p) => p.handle)).toEqual(['alpha'])
    setPrivacy(db, a, { 'find.search': 'off' })
    expect(searchPeople(db, c, 'alp')).toEqual([])
    db.run("UPDATE profiles SET visibility = 'private' WHERE user_id = ?", b)
    expect(searchPeople(db, c, 'brav')).toEqual([])
    blockUser(db, c, hatchedUser(db, 'bravura'))
    expect(searchPeople(db, c, 'bravura')).toEqual([])
  })
})

describe('explore', () => {
  test('trending counts distinct birds, public posts and the last day only', () => {
    const { db, a, b, c } = world()
    const now = Date.now()
    createPost(db, a, chirp('#popular'), now)
    createPost(db, b, chirp('#popular'), now)
    createPost(db, a, chirp('#popular again'), now)
    createPost(db, c, chirp('#lonely'), now)
    createPost(db, c, chirp('#secret', { visibility: 'flock' }), now)
    createPost(db, c, chirp('#old'), now - 3 * 86_400_000)
    const tags = trendingTags(db, now)
    expect(tags.map((t) => t.tag)).toEqual(['popular', 'lonely'])
    expect(tags[0]).toMatchObject({ birds: 2, posts: 3 })
  })

  test('suggestions skip followed, blocked and opted-out birds', () => {
    const { db, a, b, c } = world()
    const d = hatchedUser(db, 'delta')
    followUser(db, a, b)
    blockUser(db, a, c)
    expect(suggestedBirds(db, a).map((p) => p.handle)).toEqual(['delta'])
    setPrivacy(db, d, { 'find.suggest': 'off' })
    expect(suggestedBirds(db, a)).toEqual([])
  })

  test('hot posts rank by engagement', () => {
    const { db, a, b, c } = world()
    const quiet = createPost(db, a, chirp('quiet'))
    const loud = createPost(db, a, chirp('loud'))
    createPost(db, a, chirp('ignored'))
    perch(db, b, loud)
    perch(db, c, loud)
    perch(db, b, quiet)
    expect(hotPosts(db, art, c).map((p) => p.body)).toEqual(['loud', 'quiet'])
  })

  test('shorts list only short posts', () => {
    const { db, a, c } = world()
    seedPost(db, a, 'a short', 'short')
    seedPost(db, a, 'a chirp', 'chirp')
    expect(shortPosts(db, art, c, null).items.map((p) => p.body)).toEqual(['a short'])
  })
})

describe('bookmarks', () => {
  test('save, list newest first, unsave, and refuse hidden posts', () => {
    const { db, a, b, c } = world()
    const first = createPost(db, a, chirp('first'))
    const second = createPost(db, a, chirp('second'))
    const hidden = createPost(db, a, chirp('hidden', { visibility: 'flock' }))
    bookmark(db, c, first, 1000)
    bookmark(db, c, second, 2000)
    bookmark(db, c, second, 3000)
    expect(bookmarkedPosts(db, art, c, null).items.map((p) => p.body)).toEqual(['second', 'first'])
    expect(() => bookmark(db, c, hidden)).toThrow(PostError)
    unbookmark(db, c, first)
    expect(bookmarkedPosts(db, art, c, null).items).toHaveLength(1)
    expect(bookmarkedPosts(db, art, b, null).items).toEqual([])
  })
})