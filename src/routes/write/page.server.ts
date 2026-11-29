import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { postMessage } from '../../posts/errors.ts'

export const beforeLoad = signedIn

type WriteData = { csrfToken: string; error: string | null }

export const loader: Loader<ParamsOf<'/write'>, WriteData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fwrite')
  return { csrfToken: viewer.csrfToken, error: postMessage(ctx.context.url.searchParams.get('error')) }
}