import type { Db } from '../db/database.ts'

export type ConversationItem = {
  id: string; kind: string; title: string; handle: string | null; preview: string
  lastAt: number | null; unread: boolean; muted: boolean; status: string
}

export type MessageView = {
  id: string; sender: { handle: string; name: string } | null; mine: boolean; body: string
  deleted: boolean; edited: boolean; createdAt: number; story: boolean
  replyTo: { id: string; snippet: string; handle: string | null } | null
  media: { id: string; kind: string; alt: string } | null
  reactions: { reaction: string; count: number; mine: boolean }[]
}

export type ThreadView = {
  id: string; kind: string; title: string; handle: string | null; myStatus: string; isOwner: boolean; muted: boolean
  members: { handle: string; name: string; role: string }[]
  messages: MessageView[]; older: string | null; seenUpTo: string | null
}

type Row = {
  id: string; kind: string; title: string | null; lastAt: number | null; createdAt: number; status: string; muted: number
  otherHandle: string | null; otherName: string | null; preview: string | null; unread: number
}

export function inbox(db: Db, userId: string, now: number = Date.now()): { chats: ConversationItem[]; requests: ConversationItem[] } {
  const rows = db.all<Row>(
    `SELECT c.id, c.kind, c.title, c.last_message_at AS lastAt, c.created_at AS createdAt, cm.status,
       (cm.muted_until IS NOT NULL AND cm.muted_until > ?) AS muted,
       (SELECT p.handle FROM conversation_members o JOIN profiles p ON p.user_id = o.user_id WHERE o.conversation_id = c.id AND o.user_id != cm.user_id LIMIT 1) AS otherHandle,
       (SELECT p.display_name FROM conversation_members o JOIN profiles p ON p.user_id = o.user_id WHERE o.conversation_id = c.id AND o.user_id != cm.user_id LIMIT 1) AS otherName,
       (SELECT CASE WHEN m.body = '' AND m.media_id IS NOT NULL THEN 'Attachment' ELSE m.body END FROM messages m
          WHERE m.conversation_id = c.id AND m.deleted_at IS NULL AND m.state = 'visible' ORDER BY m.id DESC LIMIT 1) AS preview,
       EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.id > COALESCE(cm.last_read_message_id, '')
          AND m.sender_id IS NOT ? AND m.deleted_at IS NULL AND m.state = 'visible') AS unread
     FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
     WHERE cm.user_id = ? AND cm.status IN ('active', 'requested')
       AND NOT (c.kind = 'dm' AND EXISTS (
         SELECT 1 FROM blocks b JOIN conversation_members o ON o.conversation_id = c.id AND o.user_id != cm.user_id
         WHERE (b.blocker_id = cm.user_id AND b.blocked_id = o.user_id) OR (b.blocker_id = o.user_id AND b.blocked_id = cm.user_id)))
     ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 100`,
    now, userId, userId
  )
  const items = rows.map((row): ConversationItem => ({
    id: row.id, kind: row.kind, status: row.status, handle: row.kind === 'dm' ? row.otherHandle : null,
    title: row.kind === 'group' ? (row.title ?? 'Group') : (row.otherName ?? 'Unknown bird'),
    preview: row.preview ?? 'No messages yet', lastAt: row.lastAt, unread: row.unread === 1, muted: row.muted === 1
  }))
  return { chats: items.filter((item) => item.status === 'active'), requests: items.filter((item) => item.status === 'requested') }
}

export function unreadTotal(db: Db, userId: string, now: number = Date.now()): number {
  const { chats, requests } = inbox(db, userId, now)
  return chats.filter((chat) => chat.unread && !chat.muted).length + requests.length
}

export function openThread(db: Db, userId: string, id: string, before: string | null, now: number = Date.now(), limit = 50): ThreadView | null {
  const mine = db.get<{ role: string; status: string; mutedUntil: number | null; lastRead: string | null }>(
    'SELECT role, status, muted_until AS mutedUntil, last_read_message_id AS lastRead FROM conversation_members WHERE conversation_id = ? AND user_id = ?', id, userId
  )
  const conversation = db.get<{ kind: string; title: string | null }>('SELECT kind, title FROM conversations WHERE id = ?', id)
  if (!mine || !conversation || (mine.status !== 'active' && mine.status !== 'requested')) return null

  const members = db.all<{ handle: string; name: string; role: string; userId: string; lastRead: string | null }>(
    `SELECT p.handle, p.display_name AS name, cm.role, cm.user_id AS userId, cm.last_read_message_id AS lastRead
     FROM conversation_members cm JOIN profiles p ON p.user_id = cm.user_id WHERE cm.conversation_id = ? AND cm.status = 'active' ORDER BY cm.joined_at`, id
  )
  const other = conversation.kind === 'dm'
    ? db.get<{ handle: string; name: string; lastRead: string | null }>(
        `SELECT p.handle, p.display_name AS name, cm.last_read_message_id AS lastRead FROM conversation_members cm JOIN profiles p ON p.user_id = cm.user_id
         WHERE cm.conversation_id = ? AND cm.user_id != ?`, id, userId)
    : null

  const cursor = before !== null && /^[0-9A-Z]{1,26}$/.test(before) ? before : '\uffff'
  const rows = db.all<{
    id: string; kind: string; senderId: string | null; body: string; mediaId: string | null; replyToId: string | null
    createdAt: number; editedAt: number | null; deletedAt: number | null; handle: string | null; name: string | null
  }>(
    `SELECT m.id, m.kind AS kind, m.sender_id AS senderId, m.body, m.media_id AS mediaId, m.reply_to_id AS replyToId, m.created_at AS createdAt,
            m.edited_at AS editedAt, m.deleted_at AS deletedAt, p.handle, p.display_name AS name
     FROM messages m LEFT JOIN profiles p ON p.user_id = m.sender_id
     WHERE m.conversation_id = ? AND m.state = 'visible' AND m.id < ? ORDER BY m.id DESC LIMIT ?`,
    id, cursor, limit + 1
  )
  const page = rows.slice(0, limit).reverse()

  const messages = page.map((row): MessageView => {
    const parent = row.replyToId === null ? null : db.get<{ id: string; body: string; handle: string | null }>(
      'SELECT m.id, m.body, p.handle FROM messages m LEFT JOIN profiles p ON p.user_id = m.sender_id WHERE m.id = ? AND m.deleted_at IS NULL', row.replyToId)
    const media = row.mediaId === null || row.deletedAt !== null ? null : db.get<{ id: string; kind: string; alt: string }>(
      "SELECT id, kind, alt_text AS alt FROM media WHERE id = ? AND status = 'ready'", row.mediaId)
    return {
      id: row.id,
      sender: row.handle !== null && row.name !== null ? { handle: row.handle, name: row.name } : null,
      mine: row.senderId === userId, body: row.body, deleted: row.deletedAt !== null, edited: row.editedAt !== null, createdAt: row.createdAt,
      story: row.kind === 'story_reply',
      replyTo: parent ? { id: parent.id, snippet: parent.body.slice(0, 80), handle: parent.handle } : null,
      media,
      reactions: db
        .all<{ reaction: string; n: number; mine: number }>(
          'SELECT reaction, COUNT(*) AS n, MAX(user_id = ?) AS mine FROM message_reactions WHERE message_id = ? GROUP BY reaction ORDER BY reaction', userId, row.id)
        .map((reaction) => ({ reaction: reaction.reaction, count: reaction.n, mine: reaction.mine === 1 }))
    }
  })

  return {
    id, kind: conversation.kind, myStatus: mine.status, isOwner: mine.role === 'owner',
    muted: mine.mutedUntil !== null && mine.mutedUntil > now,
    title: conversation.kind === 'group' ? (conversation.title ?? 'Group') : (other?.name ?? 'Unknown bird'),
    handle: other?.handle ?? null,
    members: members.map((member) => ({ handle: member.handle, name: member.name, role: member.role })),
    messages, older: rows.length > limit ? (page[0]?.id ?? null) : null, seenUpTo: other?.lastRead ?? null
  }
}