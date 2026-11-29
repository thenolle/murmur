import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { listMessage } from '../../../lists/messages.ts'
import { openList } from '../../../lists/lists.ts'
import type { ListPage } from '../../../lists/lists.ts'
import { listPosts } from '../../../posts/query.ts'
import type { PostView } from '../../../posts/query.ts'
import { manifest, services } from '../../../runtime/services.ts'

type ListData = { list: ListPage; csrfToken: string | null; error: string | null; posts: PostView[]; next: string | null }

export const loader: Loader<ParamsOf<'/lists/[id]'>, ListData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const list = openList(db, viewer?.user.id ?? null, ctx.params.id)
  if (!list) return notFound()
  const page = listPosts(db, manifest(), viewer?.user.id ?? null, list.id, ctx.context.url.searchParams.get('cursor'))
  return { list, csrfToken: viewer?.csrfToken ?? null, error: listMessage(ctx.context.url.searchParams.get('error')), posts: page.items, next: page.next }
}