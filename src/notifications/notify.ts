import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { AppError } from '../runtime/errors.ts'

export const notifyGroups = {
  follows: { label: 'New followers and requests', kinds: ['follow.new', 'follow.request', 'follow.accepted'] },
  replies: { label: 'Replies and quotes', kinds: ['post.reply', 'post.quote'] },
  mentions: { label: 'Mentions', kinds: ['post.mention'] },
  reactions: { label: 'Perches and reposts', kinds: ['post.perched', 'post.reposted'] }
} as const

export type NotifyGroup = keyof typeof notifyGroups
export const notifyGroupKeys = Object.keys(notifyGroups) as NotifyGroup[]

const groupOf = (kind: string): NotifyGroup | null =>
  notifyGroupKeys.find((key) => (notifyGroups[key].kinds as readonly string[]).includes(kind)) ?? null

export function notifyPreferences(db: Db, userId: string): Record<NotifyGroup, boolean> {
  const off = new Set(
    db.all<{ key: string }>("SELECT key FROM preferences WHERE user_id = ? AND key LIKE 'notify.%' AND value = 'off'", userId).map((row) => row.key.slice(7))
  )
  return Object.fromEntries(notifyGroupKeys.map((key) => [key, !off.has(key)])) as Record<NotifyGroup, boolean>
}

export function setNotifyPreferences(db: Db, userId: string, values: Record<string, string>, now: number = Date.now()): void {
  const entries = Object.entries(values)
  for (const [key, value] of entries) {
    if (!(notifyGroupKeys as readonly string[]).includes(key) || (value !== 'on' && value !== 'off')) throw new AppError('bad_request', `Invalid notification setting: ${key}`)
  }
  db.transaction((tx) => {
    for (const [key, value] of entries) {
      tx.run(
        `INSERT INTO preferences (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        userId, `notify.${key}`, value, now
      )
    }
  })
}

export function notify(
  db: Db, userId: string, kind: string, actorId: string, now: number,
  ref: { type: string; id: string } = { type: 'user', id: actorId }
): void {
  if (actorId === userId) return
  const group = groupOf(kind)
  if (group !== null && !notifyPreferences(db, userId)[group]) return
  if (db.get('SELECT 1 AS found FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', userId, actorId, actorId, userId)) return
  if (db.get('SELECT 1 AS found FROM mutes WHERE user_id = ? AND muted_id = ? AND (expires_at IS NULL OR expires_at > ?)', userId, actorId, now)) return
  if (db.get('SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = ? AND actor_id = ? AND ref_type = ? AND ref_id = ?', userId, kind, actorId, ref.type, ref.id)) return
  db.run(
    'INSERT INTO notifications (id, user_id, kind, actor_id, ref_type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    newId(now), userId, kind, actorId, ref.type, ref.id, now
  )
}