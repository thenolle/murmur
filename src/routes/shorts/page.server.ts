import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../auth/viewer.ts'
import { shortPosts } from '../../posts/query.ts'
import type { PostView } from '../../posts/query.ts'
import { manifest, services } from '../../runtime/services.ts'

type ShortsData = { csrfToken: string | null; posts: PostView[]; next: string | null }

export const loader: Loader<ParamsOf<'/shorts'>, ShortsData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const page = shortPosts(services().db, manifest(), viewer?.user.id ?? null, ctx.context.url.searchParams.get('cursor'))
  return { csrfToken: viewer?.csrfToken ?? null, posts: page.items, next: page.next }
}