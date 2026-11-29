import type { Db } from '../db/database.ts'
import { unreadTotal } from '../messages/query.ts'
import { unreadCount } from '../notifications/inbox.ts'
import { connectedUsers, publish } from './hub.ts'

const last = new Map<string, string>()

export const counts = (db: Db, userId: string): { notifications: number; messages: number } => ({
  notifications: unreadCount(db, userId),
  messages: unreadTotal(db, userId)
})

export function pollCounts(db: Db): number {
  const users = connectedUsers()
  let sent = 0
  for (const id of users) {
    const now = counts(db, id)
    const key = `${now.notifications}:${now.messages}`
    if (last.get(id) === key) continue
    last.set(id, key)
    publish([id], 'unread', now)
    sent++
  }
  for (const id of [...last.keys()]) if (!users.includes(id)) last.delete(id)
  return sent
}

export function announceMessage(db: Db, conversationId: string, messageId: string, senderId: string): void {
  if (connectedUsers().length === 0) return
  const members = db
    .all<{ id: string }>("SELECT user_id AS id FROM conversation_members WHERE conversation_id = ? AND status = 'active' AND user_id != ?", conversationId, senderId)
    .map((row) => row.id)
  publish(members, 'message', { conversationId, id: messageId })
}