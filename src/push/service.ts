import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { inbox, notificationLink, notificationText } from '../notifications/inbox.ts'
import { isConnected } from '../realtime/hub.ts'
import type { Config } from '../runtime/config.ts'
import { AppError } from '../runtime/errors.ts'
import { vapidHeader } from './vapid.ts'

type Vapid = NonNullable<Config['vapid']>

const services = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com']

export function allowedEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    return url.protocol === 'https:' && url.port === '' && services.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
  } catch {
    return false
  }
}

export function subscribe(db: Db, userId: string, input: { endpoint: string; p256dh: string; auth: string }, now: number = Date.now()): void {
  if (!allowedEndpoint(input.endpoint)) throw new AppError('bad_request', 'That push service is not supported')
  db.transaction((tx) => {
    const others = tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ? AND endpoint != ?', userId, input.endpoint)?.n ?? 0
    if (others >= 5) throw new AppError('conflict', 'You can receive push notifications on up to 5 devices')
    tx.run(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, failures = 0`,
      newId(now), userId, input.endpoint, input.p256dh, input.auth, now
    )
  })
}

export function unsubscribe(db: Db, userId: string, endpoint: string): void {
  db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', userId, endpoint)
}

export function latestNotice(db: Db, userId: string): { title: string; body: string; url: string } {
  const item = inbox(db, userId, null, 10).items.find((entry) => !entry.read)
  return item === undefined
    ? { title: 'Murmur', body: 'You have something new', url: '/notifications' }
    : { title: 'Murmur', body: notificationText(item), url: notificationLink(item) }
}

const fail = (db: Db, id: string): void => {
  db.run('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?', id)
  db.run('DELETE FROM push_subscriptions WHERE id = ? AND failures >= 5', id)
}

export async function pushDue(db: Db, vapid: Vapid, since: number, now: number = Date.now(), send: typeof fetch = fetch): Promise<number> {
  const users = db
    .all<{ userId: string }>(
      `SELECT DISTINCT s.user_id AS userId FROM notifications n JOIN push_subscriptions s ON s.user_id = n.user_id
       WHERE n.created_at > ? AND n.read_at IS NULL`, since
    )
    .map((row) => row.userId)
    .filter((id) => !isConnected(id))
  let sent = 0
  for (const userId of users) {
    for (const sub of db.all<{ id: string; endpoint: string }>('SELECT id, endpoint FROM push_subscriptions WHERE user_id = ?', userId)) {
      try {
        const response = await send(sub.endpoint, {
          method: 'POST', headers: { authorization: await vapidHeader(sub.endpoint, vapid, now), ttl: '3600', urgency: 'normal' }, signal: AbortSignal.timeout(10_000)
        })
        if (response.ok) {
          db.run('UPDATE push_subscriptions SET last_success_at = ?, failures = 0 WHERE id = ?', now, sub.id)
          sent++
        } else if (response.status === 404 || response.status === 410) db.run('DELETE FROM push_subscriptions WHERE id = ?', sub.id)
        else fail(db, sub.id)
      } catch {
        fail(db, sub.id)
      }
    }
  }
  return sent
}