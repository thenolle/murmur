import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { myActions } from '../../moderation/appeals.ts'
import type { MyAction } from '../../moderation/appeals.ts'
import { moderationText } from '../../moderation/errors.ts'
import { services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type AppealsData = { csrfToken: string; error: string | null; status: string; actions: MyAction[] }

export const loader: Loader<ParamsOf<'/appeals'>, AppealsData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fappeals')
  return {
    csrfToken: viewer.csrfToken, status: viewer.user.status, error: moderationText(ctx.context.url.searchParams.get('error')),
    actions: myActions(services().db, viewer.user.id)
  }
}