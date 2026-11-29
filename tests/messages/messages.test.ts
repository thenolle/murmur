import { describe, expect, test } from 'bun:test'
import { MessageError } from '../../src/messages/errors.ts'
import { inbox, openThread, unreadTotal } from '../../src/messages/query.ts'
import {
  addToGroup, createGroup, deleteMessage, editMessage, leaveConversation, markRead, muteConversation, react,
  removeFromGroup, respondToRequest, sendMessage, startDm
} from '../../src/messages/service.ts'
import { blockUser, followUser } from '../../src/social/graph.ts'
import { setPrivacy } from '../../src/social/privacy.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

function world() {
  const db = seededDb()
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo'), c: hatchedUser(db, 'charlie') }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof MessageError ? error.code : 'other'
  }
  return undefined
}

const text = (body: string) => ({ body, mediaId: null, replyToId: null })
type Db = ReturnType<typeof seededDb>
const statusOf = (db: Db, id: string, user: string) =>
  db.get<{ status: string }>('SELECT status FROM conversation_members WHERE conversation_id = ? AND user_id = ?', id, user)?.status

describe('starting chats', () => {
  test('follows dm.who: everyone opens, flock asks, nobody refuses', () => {
    const { db, a, b, c } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    expect(statusOf(db, startDm(db, a, 'bravo'), b)).toBe('active')

    expect(statusOf(db, startDm(db, a, 'charlie'), c)).toBe('requested')
    const d = hatchedUser(db, 'delta')
    followUser(db, d, c)
    expect(statusOf(db, startDm(db, d, 'charlie'), c)).toBe('active')

    setPrivacy(db, a, { 'dm.who': 'nobody' })
    const e = hatchedUser(db, 'echo')
    expect(codeOf(() => startDm(db, e, 'alpha'))).toBe('closed')
    expect(codeOf(() => startDm(db, a, 'alpha'))).toBe('self')
    expect(codeOf(() => startDm(db, a, 'ghost'))).toBe('unknown_user')
  })

  test('is idempotent in both directions and refuses blocked birds', () => {
    const { db, a, b } = world()
    setPrivacy(db, a, { 'dm.who': 'everyone' })
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    const id = startDm(db, a, 'bravo')
    expect(startDm(db, b, 'alpha')).toBe(id)
    blockUser(db, a, b)
    expect(codeOf(() => startDm(db, b, 'alpha'))).toBe('blocked')
    expect(inbox(db, a).chats).toEqual([])
    expect(codeOf(() => sendMessage(db, a, id, text('hi')))).toBe('blocked')
  })
})

describe('requests and sending', () => {
  test('requests allow three messages, then wait for acceptance or decline', () => {
    const { db, a, b } = world()
    const id = startDm(db, a, 'bravo')
    for (const word of ['one', 'two', 'three']) sendMessage(db, a, id, text(word))
    expect(codeOf(() => sendMessage(db, a, id, text('four')))).toBe('request_limit')
    expect(codeOf(() => sendMessage(db, b, id, text('hello')))).toBe('accept_first')
    expect(inbox(db, b).requests.map((item) => item.id)).toEqual([id])
    respondToRequest(db, b, id, true)
    sendMessage(db, b, id, text('hello'))
    sendMessage(db, a, id, text('four'))

    const other = startDm(db, hatchedUser(db, 'delta'), 'bravo')
    respondToRequest(db, b, other, false)
    expect(codeOf(() => sendMessage(db, hatchedUser(db, 'echo'), other, text('x')))).toBe('not_member')
  })

  test('validates text, replies, outsiders and media', () => {
    const { db, a, b, c } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    const id = startDm(db, a, 'bravo')
    expect(codeOf(() => sendMessage(db, a, id, text('  ')))).toBe('empty')
    expect(codeOf(() => sendMessage(db, a, id, text('x'.repeat(2001))))).toBe('too_long')
    expect(codeOf(() => sendMessage(db, c, id, text('hi')))).toBe('not_member')
    expect(codeOf(() => sendMessage(db, a, id, { body: 'hi', mediaId: 'NOPE', replyToId: null }))).toBe('media_invalid')
    expect(codeOf(() => sendMessage(db, a, id, { body: 'hi', mediaId: null, replyToId: 'NOPE' }))).toBe('not_found')

    db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, created_at) VALUES ('M0000000000000000000000001', ?, 'image', 'ready', 'image/webp', 1, 'h', 1)", a)
    const first = sendMessage(db, a, id, { body: '', mediaId: 'M0000000000000000000000001', replyToId: null })
    expect(codeOf(() => sendMessage(db, a, id, { body: '', mediaId: 'M0000000000000000000000001', replyToId: null }))).toBe('media_invalid')
    sendMessage(db, b, id, { body: 'nice', mediaId: null, replyToId: first })
    expect(openThread(db, a, id, null)?.messages.at(-1)?.replyTo?.id).toBe(first)
  })
})

describe('read state, reactions, edits', () => {
  test('tracks unread, mute and seen', () => {
    const { db, a, b } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    const id = startDm(db, a, 'bravo')
    sendMessage(db, a, id, text('hi'))
    expect(unreadTotal(db, b)).toBe(1)
    muteConversation(db, b, id, Number.MAX_SAFE_INTEGER)
    expect(unreadTotal(db, b)).toBe(0)
    muteConversation(db, b, id, null)
    markRead(db, b, id)
    expect(unreadTotal(db, b)).toBe(0)
    expect(openThread(db, a, id, null)?.seenUpTo).not.toBeNull()
  })

  test('reactions toggle and replace, and need membership', () => {
    const { db, a, b, c } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    const id = startDm(db, a, 'bravo')
    const message = sendMessage(db, a, id, text('hi'))
    react(db, b, message, 'heart')
    react(db, b, message, 'like')
    expect(openThread(db, a, id, null)?.messages[0]?.reactions).toEqual([{ reaction: 'like', count: 1, mine: false }])
    react(db, b, message, 'like')
    expect(openThread(db, a, id, null)?.messages[0]?.reactions).toEqual([])
    expect(codeOf(() => react(db, b, message, 'poop'))).toBe('bad_reaction')
    expect(codeOf(() => react(db, c, message, 'heart'))).toBe('not_found')
  })

  test('edits are brief and personal, deletes scrub text and return media', () => {
    const { db, a, b } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    const id = startDm(db, a, 'bravo')
    const message = sendMessage(db, a, id, text('first'), 1000)
    editMessage(db, a, message, 'second', 2000)
    expect(openThread(db, a, id, null)?.messages[0]).toMatchObject({ body: 'second', edited: true })
    expect(codeOf(() => editMessage(db, b, message, 'hijack', 2000))).toBe('forbidden')
    expect(codeOf(() => editMessage(db, a, message, 'late', 1000 + 16 * 60_000))).toBe('edit_window')
    expect(deleteMessage(db, a, message)).toEqual([])
    expect(openThread(db, a, id, null)?.messages[0]).toMatchObject({ body: '', deleted: true })
    expect(inbox(db, a).chats[0]?.preview).toBe('No messages yet')
  })
})

describe('groups', () => {
  test('creation respects invite settings; only the owner manages members', () => {
    const { db, a, b, c } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    setPrivacy(db, c, { 'dm.who': 'nobody' })
    expect(codeOf(() => createGroup(db, a, '  ', ['bravo']))).toBe('title_invalid')
    expect(codeOf(() => createGroup(db, a, 'Birds', []))).toBe('group_size')
    expect(codeOf(() => createGroup(db, a, 'Birds', ['bravo', 'charlie']))).toBe('closed')

    const id = createGroup(db, a, 'Birds', ['bravo'])
    expect(openThread(db, b, id, null)?.members.map((m) => m.handle)).toEqual(['alpha', 'bravo'])
    expect(codeOf(() => addToGroup(db, b, id, 'charlie'))).toBe('forbidden')
    setPrivacy(db, c, { 'dm.who': 'everyone' })
    addToGroup(db, a, id, 'charlie')
    removeFromGroup(db, a, id, 'charlie')
    expect(openThread(db, c, id, null)).toBeNull()
    expect(codeOf(() => removeFromGroup(db, a, id, 'alpha'))).toBe('forbidden')
  })

  test('the owner leaving hands the group on, and the last one out closes it', () => {
    const { db, a, b } = world()
    setPrivacy(db, b, { 'dm.who': 'everyone' })
    const id = createGroup(db, a, 'Birds', ['bravo'])
    sendMessage(db, a, id, text('welcome'))
    leaveConversation(db, a, id)
    expect(openThread(db, b, id, null)?.isOwner).toBe(true)
    expect(openThread(db, a, id, null)).toBeNull()
    leaveConversation(db, b, id)
    expect(db.get('SELECT 1 AS found FROM conversations WHERE id = ?', id)).toBeNull()
  })
})