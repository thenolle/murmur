import type { Context } from '@gambrel/core'
import { notFound, redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../../auth/guards.ts'
import { viewerOf } from '../../../auth/viewer.ts'
import { messageText } from '../../../messages/errors.ts'
import { openThread } from '../../../messages/query.ts'
import type { ThreadView } from '../../../messages/query.ts'
import { markRead } from '../../../messages/service.ts'
import { library } from '../../../media/query.ts'
import { services } from '../../../runtime/services.ts'

export const beforeLoad = signedIn

type ThreadData = {
  csrfToken: string; error: string | null; thread: ThreadView; replyTo: string | null
  uploads: { id: string; kind: string; alt: string }[]
}

export const loader: Loader<ParamsOf<'/messages/[id]'>, ThreadData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fmessages')
  const { db } = services()
  const params = ctx.context.url.searchParams
  const thread = openThread(db, viewer.user.id, ctx.params.id, params.get('before'))
  if (!thread) return notFound()
  markRead(db, viewer.user.id, thread.id)
  return {
    csrfToken: viewer.csrfToken, error: messageText(params.get('error')), thread, replyTo: params.get('reply'),
    uploads: library(db, viewer.user.id).filter((item) => item.status === 'ready' && !item.attached).slice(0, 10).map((item) => ({ id: item.id, kind: item.kind, alt: item.alt }))
  }
}