import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { authorStories, viewersOf } from '../../../stories/query.ts'
import type { StoryView } from '../../../stories/query.ts'
import { recordView, storyText } from '../../../stories/service.ts'
import { messageText } from '../../../messages/errors.ts'
import { services } from '../../../runtime/services.ts'

type StoryData = {
  csrfToken: string | null; error: string | null; sent: boolean
  author: { handle: string; name: string }; stories: StoryView[]; index: number
  viewers: { handle: string; name: string; viewedAt: number; reaction: string | null }[]
}

export const loader: Loader<ParamsOf<'/stories/[handle]'>, StoryData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const found = authorStories(db, viewer?.user.id ?? null, ctx.params.handle)
  if (!found) return notFound()
  const params = ctx.context.url.searchParams
  const first = found.stories.findIndex((story) => !story.seen && !story.mine)
  const requested = Number(params.get('i'))
  const index = Number.isInteger(requested) && requested >= 0 ? Math.min(requested, Math.max(found.stories.length - 1, 0)) : Math.max(first, 0)
  const current = found.stories[index]
  if (current && viewer) recordView(db, viewer.user.id, current.id)
  const code = params.get('error')
  return {
    csrfToken: viewer?.csrfToken ?? null, error: storyText(code) ?? messageText(code), sent: params.get('sent') === '1',
    author: { handle: found.handle, name: found.name }, stories: found.stories, index,
    viewers: current?.mine && viewer ? viewersOf(db, viewer.user.id, current.id) : []
  }
}