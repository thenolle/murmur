import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { avatarForUser } from '../../../avatars/spec.ts'
import type { AvatarView } from '../../../avatars/types.ts'
import { pickLocale } from '../../../birds/locale.ts'
import { manifest, services } from '../../../runtime/services.ts'
import { socialMessage } from '../../../social/messages.ts'
import { openProfile } from '../../../social/profile.ts'
import type { ProfilePage } from '../../../social/profile.ts'

type ProfileData = {
  page: ProfilePage
  avatar: AvatarView | null
  csrfToken: string | null
  error: string | null
}

export const loader: Loader<ParamsOf<'/u/[handle]'>, ProfileData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const locale = pickLocale(ctx.context.request.headers.get('accept-language'))
  const page = openProfile(db, viewer?.user.id ?? null, ctx.params.handle, locale)
  if (!page) return notFound()
  return {
    page,
    avatar: avatarForUser(db, manifest(), page.userId),
    csrfToken: viewer?.csrfToken ?? null,
    error: socialMessage(ctx.context.url.searchParams.get('error'))
  }
}