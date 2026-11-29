import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'

const labels = { no_post: 'posting', no_message: 'messaging', no_media: 'uploading' } as const

export function assertAllowed(db: Db, userId: string, kind: keyof typeof labels, now: number = Date.now()): void {
  const active = (limit: string): boolean =>
    db.get('SELECT 1 AS found FROM user_limits WHERE user_id = ? AND kind = ? AND (expires_at IS NULL OR expires_at > ?)', userId, limit, now) !== null
  if (active(kind)) throw new AppError('forbidden', `A moderator has paused ${labels[kind]} on your account. See your appeals page.`)
  if (kind === 'no_post' && active('slow_mode')) {
    const last = db.get<{ at: number | null }>('SELECT MAX(created_at) AS at FROM posts WHERE author_id = ?', userId)?.at ?? 0
    if (now - last < 120_000) throw new AppError('rate_limited', 'Slow mode is on: wait two minutes between posts.', { retryAfter: Math.ceil((120_000 - (now - last)) / 1000) })
  }
}