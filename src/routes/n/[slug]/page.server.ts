import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { openNest } from '../../../nests/query.ts'
import type { NestPage } from '../../../nests/query.ts'
import { nestText } from '../../../nests/service.ts'
import { postMessage } from '../../../posts/errors.ts'
import { nestPosts } from '../../../posts/query.ts'
import type { PostView } from '../../../posts/query.ts'
import { manifest, services } from '../../../runtime/services.ts'

type NestData = { nest: NestPage; csrfToken: string | null; error: string | null; posts: PostView[]; next: string | null }

export const loader: Loader<ParamsOf<'/n/[slug]'>, NestData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const nest = openNest(db, viewer?.user.id ?? null, ctx.params.slug)
  if (!nest) return notFound()
  const params = ctx.context.url.searchParams
  const page = nestPosts(db, manifest(), viewer?.user.id ?? null, nest.id, params.get('cursor'))
  const code = params.get('error')
  return { nest, csrfToken: viewer?.csrfToken ?? null, error: nestText(code) ?? postMessage(code), posts: page.items, next: page.next }
}