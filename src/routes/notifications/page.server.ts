import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { inbox, markAllRead } from '../../notifications/inbox.ts'
import type { NotificationView } from '../../notifications/inbox.ts'
import { services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type NotificationData = { csrfToken: string; items: NotificationView[]; next: string | null }

export const loader: Loader<ParamsOf<'/notifications'>, NotificationData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fnotifications')
  const { db } = services()
  const page = inbox(db, viewer.user.id, ctx.context.url.searchParams.get('cursor'))
  markAllRead(db, viewer.user.id)
  return { csrfToken: viewer.csrfToken, items: page.items, next: page.next }
}