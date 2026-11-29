import { describe, expect, test } from 'bun:test'
import { emptyManifest } from '../../src/art/scan.ts'
import { openThread } from '../../src/messages/query.ts'
import { replyToStory } from '../../src/messages/story.ts'
import { authorStories, getStory, listHighlights, openHighlight, tray, viewersOf } from '../../src/stories/query.ts'
import {
  StoryError, archiveExpired, createHighlight, createStory, deleteHighlight, deleteStory, reactToStory, recordView, sweepArchive
} from '../../src/stories/service.ts'
import { blockUser, followUser, setClose } from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const art = emptyManifest()
const input = (extra: Partial<{ text: string; background: string; audience: string; mediaId: string | null }> = {}) =>
  ({ text: 'hello', background: 'dusk', audience: 'flock', mediaId: null, ...extra })
const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof StoryError ? error.code : 'other'
  }
  return undefined
}

function world() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

describe('creating', () => {
  test('validates content, audience, background, media and the daily limit', () => {
    const { db, a, b } = world()
    expect(codeOf(() => createStory(db, a, input({ text: '  ' })))).toBe('empty')
    expect(codeOf(() => createStory(db, a, input({ text: 'x'.repeat(281) })))).toBe('too_long')
    expect(codeOf(() => createStory(db, a, input({ audience: 'everyone' })))).toBe('bad_audience')
    expect(codeOf(() => createStory(db, a, input({ background: 'neon' })))).toBe('bad_background')
    expect(codeOf(() => createStory(db, a, input({ mediaId: 'NOPE' })))).toBe('media_invalid')
    db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, created_at) VALUES ('M0000000000000000000000001', ?, 'audio', 'ready', 'audio/mp4', 1, 'h', 1)", a)
    expect(codeOf(() => createStory(db, a, input({ mediaId: 'M0000000000000000000000001' })))).toBe('media_invalid')
    db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, created_at) VALUES ('M0000000000000000000000002', ?, 'image', 'ready', 'image/webp', 1, 'h', 1)", a)
    createStory(db, a, input({ text: '', mediaId: 'M0000000000000000000000002' }))
    expect(codeOf(() => createStory(db, a, input({ text: '', mediaId: 'M0000000000000000000000002' })))).toBe('media_invalid')
    for (let index = 0; index < 29; index++) createStory(db, b, input({ text: `story ${index}` }))
    createStory(db, b, input({ text: 'thirtieth' }))
    expect(codeOf(() => createStory(db, b, input({ text: 'one more' })))).toBe('limit')
  })
})

describe('visibility', () => {
  test('audiences, close flock, blocks, private profiles and expiry', () => {
    const { db, a, b, c } = world()
    const now = Date.now()
    const flock = createStory(db, a, input({ audience: 'flock' }), now)
    const close = createStory(db, a, input({ audience: 'close' }), now)
    const open = createStory(db, a, input({ audience: 'public' }), now)
    followUser(db, b, a)
    followUser(db, c, a)
    setClose(db, a, c, true)
    const seen = (viewer: string | null) => authorStories(db, viewer, 'alpha', now)?.stories.map((s) => s.id).sort()
    expect(seen(null)).toEqual([open])
    expect(seen(b)).toEqual([flock, open].sort())
    expect(seen(c)).toEqual([flock, close, open].sort())
    expect(seen(a)).toHaveLength(3)
    blockUser(db, a, c)
    expect(seen(c)).toEqual([])
    db.run("UPDATE profiles SET visibility = 'private' WHERE user_id = ?", a)
    expect(seen(null)).toEqual([])
    expect(getStory(db, b, open, now + 25 * 3_600_000)).toBeNull()
    expect(getStory(db, b, open, now + 25 * 3_600_000, false)).not.toBeNull()
  })
})

describe('tray, views and reactions', () => {
  test('orders rings, tracks views for the author and toggles reactions', () => {
    const { db, a, b, c } = world()
    const now = Date.now()
    followUser(db, a, b)
    followUser(db, a, c)
    const one = createStory(db, b, input(), now - 1000)
    createStory(db, c, input(), now)
    createStory(db, a, input(), now - 5000)
    expect(tray(db, art, a, now).map((item) => item.handle)).toEqual(['alpha', 'charlie', 'bravo'])
    recordView(db, a, one, now)
    recordView(db, a, one, now)
    expect(tray(db, art, a, now).find((item) => item.handle === 'bravo')?.unseen).toBe(false)
    expect(authorStories(db, b, 'bravo', now)?.stories[0]?.viewers).toBe(1)
    expect(authorStories(db, a, 'bravo', now)?.stories[0]?.viewers).toBeNull()
    expect(viewersOf(db, b, one).map((viewer) => viewer.handle)).toEqual(['alpha'])
    expect(viewersOf(db, a, one)).toEqual([])

    reactToStory(db, a, one, 'heart', now)
    expect(authorStories(db, a, 'bravo', now)?.stories[0]?.reaction).toBe('heart')
    reactToStory(db, a, one, 'heart', now)
    expect(authorStories(db, a, 'bravo', now)?.stories[0]?.reaction).toBeNull()
    expect(codeOf(() => reactToStory(db, a, one, 'poop', now))).toBe('bad_reaction')
    expect(codeOf(() => reactToStory(db, hatchedUser(db, 'delta'), one, 'heart', now))).toBe('not_found')
  })

  test('replying sends a story reply direct message', () => {
    const { db, a, b } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    followUser(db, a, b)
    const story = createStory(db, b, input())
    const conversation = replyToStory(db, a, story, 'love this')
    expect(openThread(db, b, conversation, null)?.messages[0]?.body).toBe('love this')
    expect(db.get<{ kind: string }>('SELECT kind FROM messages WHERE conversation_id = ?', conversation)?.kind).toBe('story_reply')
    expect(codeOf(() => replyToStory(db, b, story, 'self'))).toBe('forbidden')
  })
})

describe('archive and highlights', () => {
  test('stories archive after a day, live on in highlights, and are swept after a month', () => {
    const { db, a, b } = world()
    const day = 86_400_000
    const kept = createStory(db, a, input({ text: 'keep' }), 0)
    const gone = createStory(db, a, input({ text: 'drop' }), 0)
    expect(archiveExpired(db, 2 * day)).toBe(2)

    const highlight = createHighlight(db, a, '  Best   of ', [kept], 2 * day)
    expect(listHighlights(db, a)).toEqual([{ id: highlight, title: 'Best of', count: 1 }])
    expect(sweepArchive(db, 40 * day)).toEqual([])
    expect(db.get('SELECT 1 AS found FROM stories WHERE id = ?', gone)).toBeNull()
    expect(db.get('SELECT 1 AS found FROM stories WHERE id = ?', kept)).not.toBeNull()

    expect(openHighlight(db, a, highlight, 40 * day)?.stories).toHaveLength(1)
    expect(openHighlight(db, b, highlight, 40 * day)?.stories).toHaveLength(0)
    expect(codeOf(() => createHighlight(db, a, '', [kept]))).toBe('title_invalid')
    expect(codeOf(() => createHighlight(db, b, 'Mine', [kept]))).toBe('not_found')
    deleteHighlight(db, a, highlight)
    expect(sweepArchive(db, 40 * day)).toEqual([])
    expect(db.get('SELECT 1 AS found FROM stories WHERE id = ?', kept)).toBeNull()
  })

  test('deleting a story returns its media and is author only', () => {
    const { db, a, b } = world()
    db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, created_at) VALUES ('M0000000000000000000000003', ?, 'video', 'ready', 'video/mp4', 1, 'h', 1)", a)
    const id = createStory(db, a, input({ text: '', mediaId: 'M0000000000000000000000003' }))
    expect(codeOf(() => deleteStory(db, b, id))).toBe('not_found')
    expect(deleteStory(db, a, id)).toEqual(['M0000000000000000000000003'])
    expect(db.get('SELECT 1 AS found FROM media WHERE id = ?', 'M0000000000000000000000003')).toBeNull()
  })
})