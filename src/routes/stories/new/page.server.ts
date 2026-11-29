import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../../auth/guards.ts'
import { viewerOf } from '../../../auth/viewer.ts'
import { library } from '../../../media/query.ts'
import { storyText } from '../../../stories/service.ts'
import { services } from '../../../runtime/services.ts'

export const beforeLoad = signedIn

type NewStoryData = { csrfToken: string; error: string | null; uploads: { id: string; kind: string; alt: string }[] }

export const loader: Loader<ParamsOf<'/stories/new'>, NewStoryData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fstories%2Fnew')
  const uploads = library(services().db, viewer.user.id)
    .filter((item) => item.status === 'ready' && !item.attached && item.kind !== 'audio')
    .slice(0, 10).map((item) => ({ id: item.id, kind: item.kind, alt: item.alt }))
  return { csrfToken: viewer.csrfToken, error: storyText(ctx.context.url.searchParams.get('error')), uploads }
}