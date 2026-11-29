import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { moderationText } from '../../moderation/errors.ts'

export const beforeLoad = signedIn

type ReportData = { csrfToken: string; type: string; id: string; sent: boolean; error: string | null }

export const loader: Loader<ParamsOf<'/report'>, ReportData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2F')
  const params = ctx.context.url.searchParams
  return {
    csrfToken: viewer.csrfToken, type: params.get('type') ?? '', id: params.get('id') ?? '',
    sent: params.get('sent') === '1', error: moderationText(params.get('error'))
  }
}