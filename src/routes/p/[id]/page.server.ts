import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { postMessage } from '../../../posts/errors.ts'
import { postWithReplies } from '../../../posts/query.ts'
import type { PostView } from '../../../posts/query.ts'
import { manifest, services } from '../../../runtime/services.ts'

type PostData = { post: PostView; replies: PostView[]; csrfToken: string | null; error: string | null }

export const loader: Loader<ParamsOf<'/p/[id]'>, PostData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const found = postWithReplies(services().db, manifest(), viewer?.user.id ?? null, ctx.params.id)
  if (!found) return notFound()
  return { ...found, csrfToken: viewer?.csrfToken ?? null, error: postMessage(ctx.context.url.searchParams.get('error')) }
}