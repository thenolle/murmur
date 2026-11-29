import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../auth/viewer.ts'
import { evaluateUnlocks } from '../avatars/unlocks.ts'
import { postMessage } from '../posts/errors.ts'
import { library } from '../media/query.ts'
import { homeFeed } from '../posts/query.ts'
import type { PostView } from '../posts/query.ts'
import { tray } from '../stories/query.ts'
import type { TrayItem } from '../stories/query.ts'
import { manifest, services } from '../runtime/services.ts'

type HomeData = {
  viewer: { email: string; role: string; csrfToken: string } | null
  me: { handle: string; name: string } | null
  feed: PostView[]
  tray: TrayItem[]
  next: string | null
  error: string | null
  uploads: { id: string; kind: string; alt: string }[]
}

export const loader: Loader<ParamsOf<'/'>, HomeData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return { viewer: null, me: null, feed: [], tray: [], next: null, error: null, uploads: [] }
  if (viewer.user.status === 'onboarding') return redirect('/welcome')

  const { db } = services()
  evaluateUnlocks(db, viewer.user.id)
  const me = db.get<{ handle: string; name: string }>('SELECT handle, display_name AS name FROM profiles WHERE user_id = ?', viewer.user.id)
  const page = homeFeed(db, manifest(), viewer.user.id, ctx.context.url.searchParams.get('cursor'))
  return {
    viewer: { email: viewer.user.email, role: viewer.user.role, csrfToken: viewer.csrfToken },
    me,
    feed: page.items,
    tray: tray(db, manifest(), viewer.user.id),
    next: page.next,
    error: postMessage(ctx.context.url.searchParams.get('error')),
    uploads: library(db, viewer.user.id).filter((item) => item.status === 'ready' && !item.attached).slice(0, 10).map((item) => ({ id: item.id, kind: item.kind, alt: item.alt }))
  }
}