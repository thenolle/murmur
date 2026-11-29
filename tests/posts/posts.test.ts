import { describe, expect, test } from 'bun:test'
import { emptyManifest } from '../../src/art/scan.ts'
import { perch, repost, unperch, unrepost, vote } from '../../src/posts/actions.ts'
import { createPost, deletePost, editPost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { PostError } from '../../src/posts/errors.ts'
import { getVisible, homeFeed, postWithReplies } from '../../src/posts/query.ts'
import { addMutedWord, blockUser, followUser, muteUser } from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const art = emptyManifest()

function world() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

const chirp = (body: string, extra: Partial<PostInput> = {}): PostInput => ({
  kind: 'chirp', body, title: null, visibility: 'public',
  parentId: null, quoteOfId: null, sensitive: false, poll: null,
  mediaIds: [], ...extra
})

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof PostError ? error.code : 'other'
  }
  return undefined
}

type Db = ReturnType<typeof seededDb>
const count = (db: Db, sql: string, ...args: string[]): number => db.get<{ n: number }>(sql, ...args)?.n ?? 0

describe('creating', () => {
  test('stores hashtags and mentions, notifies, and bumps stats', () => {
    const { db, a, b } = world()
    const id = createPost(db, a, chirp('hello #Birds and @bravo'))
    expect(count(db, 'SELECT COUNT(*) AS n FROM post_hashtags WHERE post_id = ?', id)).toBe(1)
    expect(db.get('SELECT 1 AS found FROM mentions WHERE post_id = ? AND user_id = ?', id, b)).not.toBeNull()
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'post.mention'", b)).not.toBeNull()
    expect(db.get<{ value: number }>("SELECT value FROM user_stats WHERE user_id = ? AND key = 'posts'", a)?.value).toBe(1)
  })

  test('mentions respect blocks and mention settings', () => {
    const { db, a, b, c } = world()
    setPrivacy(db, c, { 'mention.who': 'nobody' })
    blockUser(db, b, a)
    const id = createPost(db, a, chirp('@bravo @charlie'))
    expect(count(db, 'SELECT COUNT(*) AS n FROM mentions WHERE post_id = ?', id)).toBe(0)
  })

  test('validates text, visibility, articles and polls', () => {
    const { db, a } = world()
    expect(codeOf(() => createPost(db, a, chirp('   ')))).toBe('empty')
    expect(codeOf(() => createPost(db, a, chirp('x'.repeat(301))))).toBe('too_long')
    expect(codeOf(() => createPost(db, a, chirp('bell\u0007')))).toBe('bad_text')
    expect(codeOf(() => createPost(db, a, chirp('hi', { visibility: 'nest' })))).toBe('bad_visibility')
    expect(codeOf(() => createPost(db, a, chirp('alone', { visibility: 'mentioned' })))).toBe('bad_visibility')
    expect(codeOf(() => createPost(db, a, chirp('body', { kind: 'article' })))).toBe('title_invalid')
    expect(codeOf(() => createPost(db, a, chirp('q?', { kind: 'poll', poll: { options: ['one'], minutes: 60, multiple: false } })))).toBe('poll_invalid')
    expect(codeOf(() => createPost(db, a, chirp('q?', { kind: 'poll', poll: { options: ['x', 'X'], minutes: 60, multiple: false } })))).toBe('poll_invalid')
    expect(count(db, 'SELECT COUNT(*) AS n FROM posts')).toBe(0)
  })

  test('articles get a title, slug and reading time', () => {
    const { db, a } = world()
    const id = createPost(db, a, chirp('word '.repeat(450), { kind: 'article', title: ' My Great Day! ' }))
    expect(db.get<{ title: string; slug: string; minutes: number }>('SELECT title, slug, reading_minutes AS minutes FROM articles WHERE post_id = ?', id)).toEqual({ title: 'My Great Day!', slug: 'my-great-day', minutes: 3 })
  })

  test('replies thread under the root and inherit visibility', () => {
    const { db, a, b, c } = world()
    const root = createPost(db, a, chirp('root', { visibility: 'flock' }))
    followUser(db, b, a)
    const reply = createPost(db, b, chirp('reply', { parentId: root, visibility: 'public' }))
    const second = createPost(db, a, chirp('again', { parentId: reply }))
    expect(db.get<{ visibility: string; root: string; pos: number }>('SELECT visibility, root_id AS root, thread_position AS pos FROM posts WHERE id = ?', reply)).toEqual({ visibility: 'flock', root, pos: 1 })
    expect(db.get<{ pos: number }>('SELECT thread_position AS pos FROM posts WHERE id = ?', second)?.pos).toBe(2)
    expect(db.get<{ n: number }>('SELECT reply_count AS n FROM posts WHERE id = ?', root)?.n).toBe(1)
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'post.reply'", a)).not.toBeNull()
    expect(codeOf(() => createPost(db, c, chirp('nope', { parentId: root })))).toBe('not_found')
    expect(postWithReplies(db, art, a, root)?.replies.map((r) => r.id)).toEqual([reply, second])
  })

  test('reply and quote settings are enforced', () => {
    const { db, a, b } = world()
    const open = createPost(db, a, chirp('open'))
    setPrivacy(db, a, { 'reply.who': 'nobody', 'quote.who': 'flock' })
    expect(codeOf(() => createPost(db, b, chirp('r', { parentId: open })))).toBe('forbidden')
    expect(codeOf(() => createPost(db, b, chirp('q', { quoteOfId: open })))).toBe('forbidden')
    followUser(db, b, a)
    const quote = createPost(db, b, chirp('q', { quoteOfId: open }))
    expect(db.get<{ kind: string }>('SELECT kind FROM posts WHERE id = ?', quote)?.kind).toBe('quote')
    expect(db.get<{ n: number }>('SELECT quote_count AS n FROM posts WHERE id = ?', open)?.n).toBe(1)
  })
})

describe('visibility', () => {
  test('follows the audience rules', () => {
    const { db, a, b, c } = world()
    const open = createPost(db, a, chirp('open'))
    const flock = createPost(db, a, chirp('flock', { visibility: 'flock' }))
    const secret = createPost(db, a, chirp('psst @bravo', { visibility: 'mentioned' }))
    followUser(db, b, a)

    expect(getVisible(db, null, open)).not.toBeNull()
    expect(getVisible(db, c, open)).not.toBeNull()
    expect(getVisible(db, c, flock)).toBeNull()
    expect(getVisible(db, b, flock)).not.toBeNull()
    expect(getVisible(db, a, flock)).not.toBeNull()
    expect(getVisible(db, b, secret)).not.toBeNull()
    expect(getVisible(db, c, secret)).toBeNull()

    db.run("UPDATE profiles SET visibility = 'private' WHERE user_id = ?", a)
    expect(getVisible(db, c, open)).toBeNull()
    db.run("UPDATE profiles SET visibility = 'public' WHERE user_id = ?", a)
    blockUser(db, a, c)
    expect(getVisible(db, c, open)).toBeNull()
  })
})

describe('feed', () => {
  test('shows own and followed posts, and honours mutes and muted words', () => {
    const { db, a, b, c } = world()
    followUser(db, b, a)
    createPost(db, a, chirp('from alpha'))
    createPost(db, b, chirp('from bravo spoiler'))
    createPost(db, c, chirp('from charlie'))
    expect(homeFeed(db, art, b, null).items.map((p) => p.body).sort()).toEqual(['from alpha', 'from bravo spoiler'])
    addMutedWord(db, b, 'alpha', true)
    expect(homeFeed(db, art, b, null).items.map((p) => p.body)).toEqual(['from bravo spoiler'])
    muteUser(db, b, a, null)
    expect(homeFeed(db, art, b, null).items).toHaveLength(1)
  })

  test('includes reposts from the flock', () => {
    const { db, a, b, c } = world()
    followUser(db, c, b)
    const id = createPost(db, a, chirp('original'))
    repost(db, b, id)
    const [item] = homeFeed(db, art, c, null).items
    expect(item?.body).toBe('original')
    expect(item?.repostedBy).toBe('bravo')
  })

  test('pages with a cursor', () => {
    const { db, a } = world()
    for (const [index, at] of [1000, 2000, 3000].entries()) createPost(db, a, chirp(`post ${index}`), at)
    const first = homeFeed(db, art, a, null, 10_000, 2)
    expect(first.items.map((p) => p.body)).toEqual(['post 2', 'post 1'])
    const second = homeFeed(db, art, a, first.next, 10_000, 2)
    expect(second.items.map((p) => p.body)).toEqual(['post 0'])
    expect(second.next).toBeNull()
  })
})

describe('reactions and polls', () => {
  test('perches are idempotent, counted and notified once', () => {
    const { db, a, b } = world()
    const id = createPost(db, a, chirp('hi'))
    perch(db, b, id)
    perch(db, b, id)
    expect(db.get<{ n: number }>('SELECT perch_count AS n FROM posts WHERE id = ?', id)?.n).toBe(1)
    expect(count(db, "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'post.perched'", a)).toBe(1)
    expect(db.get<{ value: number }>("SELECT value FROM user_stats WHERE user_id = ? AND key = 'perches_received'", a)?.value).toBe(1)
    unperch(db, b, id)
    expect(db.get<{ n: number }>('SELECT perch_count AS n FROM posts WHERE id = ?', id)?.n).toBe(0)
    perch(db, a, id)
    expect(count(db, "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'post.perched'", a)).toBe(1)
  })

  test('only public posts can be reposted', () => {
    const { db, a, b } = world()
    followUser(db, b, a)
    const flock = createPost(db, a, chirp('flock', { visibility: 'flock' }))
    expect(codeOf(() => repost(db, b, flock))).toBe('forbidden')
    const open = createPost(db, a, chirp('open'))
    repost(db, b, open)
    expect(db.get<{ n: number }>('SELECT repost_count AS n FROM posts WHERE id = ?', open)?.n).toBe(1)
    unrepost(db, b, open)
    expect(db.get<{ n: number }>('SELECT repost_count AS n FROM posts WHERE id = ?', open)?.n).toBe(0)
  })

  test('polls take one vote per person and close on time', () => {
    const { db, a, b, c } = world()
    const id = createPost(db, a, chirp('Best bird?', { kind: 'poll', poll: { options: ['Robin', 'Wren'], minutes: 60, multiple: false } }), 1000)
    const options = db.all<{ id: string }>('SELECT id FROM poll_options WHERE post_id = ? ORDER BY position', id).map((o) => o.id)
    vote(db, b, id, [options[0] ?? ''], 2000)
    expect(codeOf(() => vote(db, b, id, [options[1] ?? ''], 2000))).toBe('already_voted')
    expect(codeOf(() => vote(db, c, id, ['nope'], 2000))).toBe('bad_option')
    expect(codeOf(() => vote(db, c, id, options, 2000))).toBe('bad_option')
    expect(codeOf(() => vote(db, c, id, [options[1] ?? ''], 1000 + 61 * 60_000))).toBe('poll_closed')
    expect(db.get<{ n: number }>('SELECT vote_count AS n FROM poll_options WHERE id = ?', options[0] ?? '')?.n).toBe(1)
  })
})

describe('editing and deleting', () => {
  test('edits keep revisions and only work briefly, for the author', () => {
    const { db, a, b } = world()
    const id = createPost(db, a, chirp('first #one'), 1000)
    editPost(db, a, id, 'second #two', 2000)
    expect(db.get<{ body: string }>('SELECT body FROM post_revisions WHERE post_id = ?', id)?.body).toBe('first #one')
    expect(db.get<{ tag: string }>('SELECT h.tag FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id WHERE ph.post_id = ?', id)?.tag).toBe('two')
    expect(codeOf(() => editPost(db, b, id, 'hijack', 2000))).toBe('forbidden')
    expect(codeOf(() => editPost(db, a, id, 'late', 1000 + 31 * 60_000))).toBe('edit_window')
  })

  test('deleting scrubs the content and the counters', () => {
    const { db, a, b } = world()
    const root = createPost(db, a, chirp('root'))
    const reply = createPost(db, b, chirp('reply #tag', { parentId: root }))
    deletePost(db, b, reply)
    expect(db.get<{ body: string; deleted: number | null }>('SELECT body, deleted_at AS deleted FROM posts WHERE id = ?', reply)?.body).toBe('')
    expect(count(db, 'SELECT COUNT(*) AS n FROM post_hashtags WHERE post_id = ?', reply)).toBe(0)
    expect(db.get<{ n: number }>('SELECT reply_count AS n FROM posts WHERE id = ?', root)?.n).toBe(0)
    expect(getVisible(db, a, reply)).toBeNull()
    expect(codeOf(() => deletePost(db, a, root.replace(/.$/, '0')))).toBe('not_found')
  })
})