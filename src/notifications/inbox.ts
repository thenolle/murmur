import type { Db } from '../db/database.ts'
import { getVisible } from '../posts/query.ts'

export type NotificationView = {
  id: string
  kind: string
  actor: { handle: string; name: string } | null
  refType: string | null
  refId: string | null
  createdAt: number
  read: boolean
}

type Row = { id: string; kind: string; refType: string | null; refId: string | null; createdAt: number; readAt: number | null; handle: string | null; name: string | null }

export function inbox(db: Db, userId: string, cursor: string | null, limit = 30): { items: NotificationView[]; next: string | null } {
  const before = cursor !== null && /^[0-9A-Z]{1,26}$/.test(cursor) ? cursor : '\uffff'
  const rows = db.all<Row>(
    `SELECT n.id, n.kind, n.ref_type AS refType, n.ref_id AS refId, n.created_at AS createdAt, n.read_at AS readAt, p.handle, p.display_name AS name
     FROM notifications n LEFT JOIN profiles p ON p.user_id = n.actor_id
     WHERE n.user_id = ? AND n.id < ? ORDER BY n.id DESC LIMIT ?`,
    userId, before, limit + 1
  )
  const page = rows.slice(0, limit)
  const items = page
    .filter((row) => row.refType !== 'post' || (row.refId !== null && getVisible(db, userId, row.refId) !== null))
    .map((row): NotificationView => ({
      id: row.id, kind: row.kind, refType: row.refType, refId: row.refId, createdAt: row.createdAt, read: row.readAt !== null,
      actor: row.handle !== null && row.name !== null ? { handle: row.handle, name: row.name } : null
    }))
  return { items, next: rows.length > limit ? (page.at(-1)?.id ?? null) : null }
}

export function unreadCount(db: Db, userId: string): number {
  return db.get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)?.n ?? 0
}

export function markAllRead(db: Db, userId: string, now: number = Date.now()): void {
  db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now, userId)
}

export function clearInbox(db: Db, userId: string): void {
  db.run('DELETE FROM notifications WHERE user_id = ?', userId)
}

export function purgeNotifications(db: Db, now: number = Date.now()): number {
  return db.run('DELETE FROM notifications WHERE (read_at IS NOT NULL AND created_at < ?) OR created_at < ?', now - 90 * 86_400_000, now - 180 * 86_400_000).changes
}

const verbs: Record<string, string> = {
  'follow.new': 'joined your flock',
  'follow.request': 'asked to join your flock',
  'follow.accepted': 'accepted your request',
  'post.reply': 'replied to you',
  'post.quote': 'quoted you',
  'post.mention': 'mentioned you',
  'post.perched': 'perched your post',
  'post.reposted': 'reposted your post',
  'proposal.accepted': 'accepted your species suggestion',
  'proposal.rejected': 'reviewed your species suggestion'
}

export function notificationText(item: Pick<NotificationView, 'kind' | 'actor'>): string {
  const system: Record<string, string> = {
    'moderation.action': 'A moderator took action on your account',
    'moderation.appeal': 'Your appeal was reviewed',
    'cosmetic.unlocked': 'You unlocked a new wardrobe item',
    'achievement.earned': 'You earned a new achievement',
    'journey.arrived': 'Your migration journey has ended',
    'event.promoted': 'You got a spot at an event',
    'event.cancelled': 'An event you joined was cancelled'
  }
  const fixed = system[item.kind]
  if (fixed !== undefined) return fixed
  const verb = verbs[item.kind] ?? 'did something'
  return `${item.actor?.name ?? 'Someone'} ${verb}`
}

export function notificationLink(item: Pick<NotificationView, 'kind' | 'actor' | 'refType' | 'refId'>): string {
  if (item.refType === 'action') return '/appeals'
  if (item.refType === 'proposal') return '/proposals'
  if (item.refType === 'event' && item.refId !== null) return `/events/${item.refId}`
  if (item.refType === 'region' && item.refId !== null) return `/regions/${item.refId}`
  if (item.refType === 'post' && item.refId !== null) return `/p/${item.refId}`
  if (item.kind === 'achievement.earned') return '/wallet'
  if (item.kind === 'cosmetic.unlocked') return '/wardrobe'
  if (item.kind === 'follow.request') return '/settings'
  return item.actor ? `/u/${item.actor.handle}` : '/'
}