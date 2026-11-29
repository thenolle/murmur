import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { mediaInUse } from '../media/usage.ts'
import { cleanBody, size } from '../posts/text.ts'
import { allowedBy, relation } from '../social/graph.ts'
import { getPrivacy } from '../social/privacy.ts'
import { assertAllowed } from '../moderation/limits.ts'
import { afterAccept, assertClean, screen } from '../moderation/filters.ts'
import { announceMessage } from '../realtime/live.ts'
import { MessageError } from './errors.ts'

const messageLimits = { body: 2000, group: 50, title: 60, editMs: 15 * 60_000, requestMessages: 3 } as const
export const reactionKeys: readonly string[] = ['heart', 'laugh', 'like', 'wow', 'sad', 'thanks']

const seat = (db: Db, id: string, userId: string) =>
  db.get<{ role: string; status: string }>('SELECT role, status FROM conversation_members WHERE conversation_id = ? AND user_id = ?', id, userId)

function idOfHandle(db: Db, handle: string): string {
  const row = db.get<{ id: string }>(
    "SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.handle = ? AND u.status = 'active'",
    handle.trim().toLowerCase()
  )
  if (!row) throw new MessageError('unknown_user')
  return row.id
}

function checkText(raw: string, hasMedia: boolean): string {
  const body = cleanBody(raw)
  if (body === null) throw new MessageError('bad_text')
  if (body === '' && !hasMedia) throw new MessageError('empty')
  if (size(body) > messageLimits.body) throw new MessageError('too_long')
  return body
}

function mayInvite(db: Db, actor: string, target: string, now: number): void {
  const rel = relation(db, actor, target, now)
  if (rel.blocked || rel.blockedBy) throw new MessageError('blocked')
  if (!allowedBy(db, actor, target, 'dm.who')) throw new MessageError('closed')
}

export function startDm(db: Db, userId: string, handle: string, now: number = Date.now()): string {
  return db.transaction((tx) => {
    const other = idOfHandle(tx, handle)
    if (other === userId) throw new MessageError('self')
    const rel = relation(tx, userId, other, now)
    if (rel.blocked || rel.blockedBy) throw new MessageError('blocked')

    const key = [userId, other].sort().join(':')
    const existing = tx.get<{ id: string }>('SELECT id FROM conversations WHERE dm_key = ?', key)
    if (existing) {
      tx.run("UPDATE conversation_members SET status = 'active' WHERE conversation_id = ? AND user_id = ? AND status = 'left'", existing.id, userId)
      return existing.id
    }
    const policy = getPrivacy(tx, other)['dm.who']
    if (policy === 'nobody') throw new MessageError('closed')
    const open = policy === 'everyone' || rel.following
    const id = newId(now)
    tx.run("INSERT INTO conversations (id, kind, dm_key, created_by, created_at) VALUES (?, 'dm', ?, ?, ?)", id, key, userId, now)
    tx.run("INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', 'active', ?)", id, userId, now)
    tx.run('INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, ?, ?, ?)', id, other, 'member', open ? 'active' : 'requested', now)
    return id
  })
}

export function createGroup(db: Db, userId: string, rawTitle: string, handles: string[], now: number = Date.now()): string {
  const title = rawTitle.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (size(title) < 1 || size(title) > messageLimits.title || /\p{C}/u.test(title)) throw new MessageError('title_invalid')
  return db.transaction((tx) => {
    const others = [...new Set(handles.map((handle) => idOfHandle(tx, handle)))].filter((id) => id !== userId)
    if (others.length < 1 || others.length + 1 > messageLimits.group) throw new MessageError('group_size')
    for (const other of others) mayInvite(tx, userId, other, now)
    const id = newId(now)
    tx.run("INSERT INTO conversations (id, kind, title, created_by, created_at) VALUES (?, 'group', ?, ?, ?)", id, title, userId, now)
    tx.run("INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, 'owner', 'active', ?)", id, userId, now)
    for (const other of others) {
      tx.run("INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', 'active', ?)", id, other, now)
    }
    return id
  })
}

function ownedGroup(db: Db, actor: string, id: string): void {
  const kind = db.get<{ kind: string }>('SELECT kind FROM conversations WHERE id = ?', id)?.kind
  if (kind !== 'group') throw new MessageError('not_found')
  if (seat(db, id, actor)?.role !== 'owner') throw new MessageError('forbidden')
}

export function addToGroup(db: Db, actor: string, id: string, handle: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    ownedGroup(tx, actor, id)
    const target = idOfHandle(tx, handle)
    mayInvite(tx, actor, target, now)
    const count = tx.get<{ n: number }>("SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ? AND status = 'active'", id)?.n ?? 0
    if (count >= messageLimits.group) throw new MessageError('group_size')
    tx.run(
      `INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', 'active', ?)
       ON CONFLICT(conversation_id, user_id) DO UPDATE SET status = 'active', joined_at = excluded.joined_at`,
      id, target, now
    )
  })
}

export function removeFromGroup(db: Db, actor: string, id: string, handle: string): void {
  ownedGroup(db, actor, id)
  const target = idOfHandle(db, handle)
  if (target === actor) throw new MessageError('forbidden')
  db.run("UPDATE conversation_members SET status = 'removed' WHERE conversation_id = ? AND user_id = ? AND status = 'active'", id, target)
}

export function leaveConversation(db: Db, userId: string, id: string): void {
  db.transaction((tx) => {
    const kind = tx.get<{ kind: string }>('SELECT kind FROM conversations WHERE id = ?', id)?.kind
    if (kind !== 'dm' && kind !== 'group') throw new MessageError('forbidden')
    const mine = seat(tx, id, userId)
    if (!mine || mine.status === 'left' || mine.status === 'removed') throw new MessageError('not_member')
    tx.run("UPDATE conversation_members SET status = 'left', role = 'member' WHERE conversation_id = ? AND user_id = ?", id, userId)
    if (mine.role !== 'owner') return
    const heir = tx.get<{ userId: string }>(
      "SELECT user_id AS userId FROM conversation_members WHERE conversation_id = ? AND status = 'active' ORDER BY joined_at LIMIT 1",
      id
    )
    if (heir) tx.run("UPDATE conversation_members SET role = 'owner' WHERE conversation_id = ? AND user_id = ?", id, heir.userId)
    else tx.run('DELETE FROM conversations WHERE id = ?', id)
  })
}

export function respondToRequest(db: Db, userId: string, id: string, accept: boolean): void {
  const changes = db.run(
    'UPDATE conversation_members SET status = ? WHERE conversation_id = ? AND user_id = ? AND status = ?',
    accept ? 'active' : 'removed', id, userId, 'requested'
  ).changes
  if (changes === 0) throw new MessageError('not_found')
}

export function muteConversation(db: Db, userId: string, id: string, until: number | null): void {
  if (db.run("UPDATE conversation_members SET muted_until = ? WHERE conversation_id = ? AND user_id = ? AND status = 'active'", until, id, userId).changes === 0) {
    throw new MessageError('not_member')
  }
}

export function markRead(db: Db, userId: string, id: string): void {
  db.run(
    `UPDATE conversation_members SET last_read_message_id = (SELECT MAX(id) FROM messages WHERE conversation_id = ?)
     WHERE conversation_id = ? AND user_id = ? AND status IN ('active', 'requested')`,
    id, id, userId
  )
}

type SendInput = { body: string; mediaId: string | null; replyToId: string | null; storyId?: string | null }

export function sendMessage(db: Db, userId: string, conversationId: string, input: SendInput, now: number = Date.now()): string {
  return db.transaction((tx) => {
    assertAllowed(tx, userId, 'no_message', now)
    const body = checkText(input.body, input.mediaId !== null)
    const mine = seat(tx, conversationId, userId)
    if (!mine || (mine.status !== 'active' && mine.status !== 'requested')) throw new MessageError('not_member')
    if (mine.status === 'requested') throw new MessageError('accept_first')
    const kind = tx.get<{ kind: string }>('SELECT kind FROM conversations WHERE id = ?', conversationId)?.kind
    if (kind === undefined) throw new MessageError('not_found')

    if (kind === 'dm') {
      const other = tx.get<{ userId: string; status: string }>(
        'SELECT user_id AS userId, status FROM conversation_members WHERE conversation_id = ? AND user_id != ?', conversationId, userId
      )
      if (!other) throw new MessageError('not_found')
      const rel = relation(tx, userId, other.userId, now)
      if (rel.blocked || rel.blockedBy) throw new MessageError('blocked')
      if (other.status === 'removed') throw new MessageError('declined')
      if (other.status === 'requested') {
        const sent = tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND sender_id = ?', conversationId, userId)?.n ?? 0
        if (sent >= messageLimits.requestMessages) throw new MessageError('request_limit')
      }
      if (other.status === 'left') tx.run("UPDATE conversation_members SET status = 'active' WHERE conversation_id = ? AND user_id = ?", conversationId, other.userId)
    }

    if (input.mediaId !== null) {
      const media = tx.get(
        `SELECT 1 AS found FROM media m WHERE m.id = ? AND m.owner_id = ? AND m.status = 'ready'
           AND NOT ${mediaInUse('m')}`,
        input.mediaId, userId
      )
      if (media === null) throw new MessageError('media_invalid')
    }
    if (input.replyToId !== null && tx.get('SELECT 1 AS found FROM messages WHERE id = ? AND conversation_id = ? AND deleted_at IS NULL', input.replyToId, conversationId) === null) {
      throw new MessageError('not_found')
    }

    const verdict = screen(tx, userId, body, 'messages', now)
    const id = newId(now)
    tx.run(
      'INSERT INTO messages (id, conversation_id, sender_id, kind, body, media_id, reply_to_id, story_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, conversationId, userId, input.storyId ? 'story_reply' : input.mediaId === null ? 'text' : 'media', body, input.mediaId, input.replyToId, input.storyId ?? null, now
    )
    tx.run('UPDATE conversations SET last_message_at = ? WHERE id = ?', now, conversationId)
    tx.run('UPDATE conversation_members SET last_read_message_id = ? WHERE conversation_id = ? AND user_id = ?', id, conversationId, userId)
    afterAccept(tx, userId, verdict, { type: 'message', id }, now)
    setTimeout(() => announceMessage(tx, conversationId, id, userId), 0)
    return id
  })
}

export function editMessage(db: Db, userId: string, id: string, rawBody: string, now: number = Date.now()): void {
  const row = db.get<{ senderId: string | null; createdAt: number; deletedAt: number | null; mediaId: string | null }>(
    'SELECT sender_id AS senderId, created_at AS createdAt, deleted_at AS deletedAt, media_id AS mediaId FROM messages WHERE id = ?', id
  )
  if (!row || row.deletedAt !== null) throw new MessageError('not_found')
  if (row.senderId !== userId) throw new MessageError('forbidden')
  if (now - row.createdAt >= messageLimits.editMs) throw new MessageError('edit_window')
  const body = checkText(rawBody, row.mediaId !== null)
  assertClean(db, body, 'messages')
  db.run('UPDATE messages SET body = ?, edited_at = ? WHERE id = ?', body, now, id)
}

export function deleteMessage(db: Db, userId: string, id: string, now: number = Date.now()): string[] {
  return db.transaction((tx) => {
    const row = tx.get<{ senderId: string | null; conversationId: string; deletedAt: number | null; mediaId: string | null }>(
      'SELECT sender_id AS senderId, conversation_id AS conversationId, deleted_at AS deletedAt, media_id AS mediaId FROM messages WHERE id = ?', id
    )
    if (!row || row.deletedAt !== null) throw new MessageError('not_found')
    const mine = seat(tx, row.conversationId, userId)
    if (row.senderId !== userId && !(mine?.status === 'active' && (mine.role === 'owner' || mine.role === 'admin'))) throw new MessageError('forbidden')
    tx.run("UPDATE messages SET body = '', deleted_at = ? WHERE id = ?", now, id)
    tx.run('DELETE FROM message_reactions WHERE message_id = ?', id)
    if (row.mediaId === null) return []
    tx.run('DELETE FROM media WHERE id = ?', row.mediaId)
    return [row.mediaId]
  })
}

export function react(db: Db, userId: string, messageId: string, reaction: string, now: number = Date.now()): void {
  if (!reactionKeys.includes(reaction)) throw new MessageError('bad_reaction')
  db.transaction((tx) => {
    const row = tx.get<{ conversationId: string }>('SELECT conversation_id AS conversationId FROM messages WHERE id = ? AND deleted_at IS NULL', messageId)
    if (!row || seat(tx, row.conversationId, userId)?.status !== 'active') throw new MessageError('not_found')
    const current = tx.get<{ reaction: string }>('SELECT reaction FROM message_reactions WHERE message_id = ? AND user_id = ?', messageId, userId)
    if (current?.reaction === reaction) {
      tx.run('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?', messageId, userId)
      return
    }
    tx.run(
      `INSERT INTO message_reactions (message_id, user_id, reaction, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(message_id, user_id) DO UPDATE SET reaction = excluded.reaction, created_at = excluded.created_at`,
      messageId, userId, reaction, now
    )
  })
}