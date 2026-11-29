import type { Context } from '@gambrel/core'
import type { Loader, RouteParams } from '@gambrel/router'
import { viewerOf } from '../auth/viewer.ts'
import { services } from '../runtime/services.ts'
import { unreadCount } from '../notifications/inbox.ts'
import { unreadTotal } from '../messages/query.ts'

type LayoutData = { path: string; handle: string | null; signedIn: boolean; unread: number; messages: number }

export const loader: Loader<RouteParams, LayoutData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const path = ctx.context.url.pathname
  if (!viewer) return { path, handle: null, signedIn: false, unread: 0, messages: 0 }
  const { db } = services()
  const handle = db.get<{ handle: string }>('SELECT handle FROM profiles WHERE user_id = ?', viewer.user.id)?.handle ?? null
  return { path, handle, signedIn: true, unread: unreadCount(db, viewer.user.id), messages: unreadTotal(db, viewer.user.id) }
}