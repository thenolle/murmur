import { describe, expect, test } from 'bun:test'
import { createPost, deletePost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { perch } from '../../src/posts/actions.ts'
import { inbox, markAllRead, notificationLink, notificationText, purgeNotifications, unreadCount, clearInbox } from '../../src/notifications/inbox.ts'
import { notify, notifyPreferences, setNotifyPreferences } from '../../src/notifications/notify.ts'
import { blockUser, followUser, muteUser } from '../../src/social/graph.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

function world() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

const kinds = (db: ReturnType<typeof seededDb>, user: string): string[] =>
  db.all<{ kind: string }>("SELECT kind FROM notifications WHERE user_id = ? AND kind != 'cosmetic.unlocked' ORDER BY id", user).map((row) => row.kind)

const chirp = (body: string): PostInput => ({
  kind: 'chirp', body, title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: []
})

describe('notify', () => {
  test('skips self, switched-off kinds, blocks, mutes and duplicates', () => {
    const { db, a, b, c } = world()
    const ref = { type: 'post', id: 'X' }
    notify(db, a, 'post.perched', a, 1, ref)
    notify(db, a, 'post.perched', b, 2, ref)
    notify(db, a, 'post.perched', b, 3, ref)
    setNotifyPreferences(db, a, { reactions: 'off' })
    notify(db, a, 'post.reposted', c, 4, ref)
    setNotifyPreferences(db, a, { reactions: 'on' })
    muteUser(db, a, c, null)
    notify(db, a, 'post.reposted', c, 5, ref)
    blockUser(db, a, b)
    notify(db, a, 'post.mention', b, 6, ref)
    expect(kinds(db, a)).toEqual(['post.perched'])
  })

  test('preferences default on and validate input', () => {
    const { db, a } = world()
    expect(notifyPreferences(db, a)).toEqual({ follows: true, replies: true, mentions: true, reactions: true })
    setNotifyPreferences(db, a, { replies: 'off' })
    expect(notifyPreferences(db, a).replies).toBe(false)
    expect(() => setNotifyPreferences(db, a, { nope: 'on' })).toThrow()
    expect(() => setNotifyPreferences(db, a, { replies: 'maybe' })).toThrow()
  })

  test('real actions create notifications and respect preferences', () => {
    const { db, a, b } = world()
    followUser(db, b, a)
    const id = createPost(db, a, chirp('hello'))
    perch(db, b, id)
    setNotifyPreferences(db, a, { replies: 'off' })
    createPost(db, b, { ...chirp('reply'), parentId: id })
    expect(kinds(db, a)).toEqual(['follow.new', 'post.perched'])
  })
})

describe('inbox', () => {
  test('lists newest first, pages, counts unread and clears', () => {
    const { db, a, b } = world()
    for (const [index, kind] of ['follow.new', 'post.mention', 'follow.accepted'].entries()) notify(db, a, kind, b, 1000 + index)
    const first = inbox(db, a, null, 2)
    expect(first.items.map((item) => item.kind)).toEqual(['follow.accepted', 'post.mention'])
    expect(inbox(db, a, first.next, 2).items.map((item) => item.kind)).toEqual(['follow.new'])
    expect(unreadCount(db, a)).toBe(3)
    markAllRead(db, a)
    expect(unreadCount(db, a)).toBe(0)
    expect(inbox(db, a, null).items.every((item) => item.read)).toBe(true)
    clearInbox(db, a)
    expect(inbox(db, a, null).items).toEqual([])
  })

  test('hides notifications about posts that are gone', () => {
    const { db, a, b } = world()
    const id = createPost(db, a, chirp('soon gone'))
    perch(db, b, id)
    const postNotices = () => inbox(db, a, null).items.filter((item) => item.refType === 'post')
    expect(postNotices()).toHaveLength(1)
    deletePost(db, a, id)
    expect(postNotices()).toHaveLength(0)
  })

  test('retention drops old read rows and very old rows', () => {
    const { db, a, b } = world()
    const day = 86_400_000
    const now = 400 * day
    notify(db, a, 'follow.new', b, now - 100 * day)
    notify(db, a, 'post.mention', b, now - 200 * day, { type: 'user', id: 'x' })
    notify(db, a, 'follow.accepted', b, now - 1 * day)
    db.run('UPDATE notifications SET read_at = ? WHERE kind = ?', now, 'follow.new')
    expect(purgeNotifications(db, now)).toBe(2)
    expect(kinds(db, a)).toEqual(['follow.accepted'])
  })

  test('describes and links each kind', () => {
    const actor = { name: 'Pip', handle: 'pip' }
    expect(notificationText({ kind: 'post.reply', actor })).toBe('Pip replied to you')
    expect(notificationText({ kind: 'cosmetic.unlocked', actor: null })).toBe('You unlocked a new wardrobe item')
    expect(notificationLink({ kind: 'post.reply', actor, refType: 'post', refId: 'P1' })).toBe('/p/P1')
    expect(notificationLink({ kind: 'follow.new', actor, refType: 'user', refId: 'u' })).toBe('/u/pip')
    expect(notificationLink({ kind: 'follow.request', actor, refType: 'user', refId: 'u' })).toBe('/settings')
  })
})