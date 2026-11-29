import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../../auth/guards.ts'
import { viewerOf } from '../../../auth/viewer.ts'
import { listHighlights, myStories } from '../../../stories/query.ts'
import type { StoryView } from '../../../stories/query.ts'
import { storyText } from '../../../stories/service.ts'
import { services } from '../../../runtime/services.ts'

export const beforeLoad = signedIn

type ArchiveData = { csrfToken: string; error: string | null; stories: StoryView[]; highlights: { id: string; title: string; count: number }[] }

export const loader: Loader<ParamsOf<'/stories/archive'>, ArchiveData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fstories%2Farchive')
  const { db } = services()
  return {
    csrfToken: viewer.csrfToken, error: storyText(ctx.context.url.searchParams.get('error')),
    stories: myStories(db, viewer.user.id), highlights: listHighlights(db, viewer.user.id)
  }
}