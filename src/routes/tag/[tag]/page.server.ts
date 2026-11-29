import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { tagPosts } from '../../../posts/query.ts'
import type { PostView } from '../../../posts/query.ts'
import { manifest, services } from '../../../runtime/services.ts'

type TagData = { tag: string; csrfToken: string | null; posts: PostView[]; next: string | null }

export const loader: Loader<ParamsOf<'/tag/[tag]'>, TagData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const tag = ctx.params.tag.toLowerCase()
  const page = tagPosts(services().db, manifest(), viewer?.user.id ?? null, tag, ctx.context.url.searchParams.get('cursor'))
  return { tag, csrfToken: viewer?.csrfToken ?? null, posts: page.items, next: page.next }
}