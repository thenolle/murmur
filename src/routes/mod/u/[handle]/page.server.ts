import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../../../auth/guards.ts'
import { hasRole, viewerOf } from '../../../../auth/viewer.ts'
import { moderationText } from '../../../../moderation/errors.ts'
import { userFile } from '../../../../moderation/query.ts'
import type { UserFile } from '../../../../moderation/query.ts'
import { services } from '../../../../runtime/services.ts'

export const beforeLoad = signedIn

type FileData = { csrfToken: string; admin: boolean; error: string | null; file: UserFile }

export const loader: Loader<ParamsOf<'/mod/u/[handle]'>, FileData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer || !hasRole(viewer, 'moderator')) return notFound()
  const file = userFile(services().db, ctx.params.handle)
  if (!file) return notFound()
  return { csrfToken: viewer.csrfToken, admin: viewer.user.role === 'admin', error: moderationText(ctx.context.url.searchParams.get('error')), file }
}