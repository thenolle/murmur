import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { avatarForUser } from '../../../avatars/spec.ts'
import type { AvatarView } from '../../../avatars/types.ts'
import { pickLocale } from '../../../birds/locale.ts'
import { postMessage } from '../../../posts/errors.ts'
import { profilePosts } from '../../../posts/query.ts'
import type { PostView } from '../../../posts/query.ts'
import { manifest, services } from '../../../runtime/services.ts'
import { socialMessage } from '../../../social/messages.ts'
import { openProfile } from '../../../social/profile.ts'
import type { ProfilePage } from '../../../social/profile.ts'
import { listHighlights } from '../../../stories/query.ts'

type ProfileData = {
  page: ProfilePage
  avatar: AvatarView | null
  csrfToken: string | null
  error: string | null
  highlights: { id: string; title: string; count: number }[]
  posts: PostView[]
  next: string | null
}

export const loader: Loader<ParamsOf<'/u/[handle]'>, ProfileData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const viewerId = viewer?.user.id ?? null
  const page = openProfile(db, viewerId, ctx.params.handle, pickLocale(ctx.context.request.headers.get('accept-language')))
  if (!page) return notFound()
  const art = manifest()
  const feed = page.access === 'full' ? profilePosts(db, art, viewerId, page.userId, ctx.context.url.searchParams.get('cursor')) : { items: [], next: null }
  const code = ctx.context.url.searchParams.get('error')
  return {
    page,
    avatar: avatarForUser(db, art, page.userId),
    csrfToken: viewer?.csrfToken ?? null,
    error: socialMessage(code) ?? postMessage(code),
    highlights: page.access === 'full' ? listHighlights(db, page.userId) : [],
    posts: feed.items,
    next: feed.next
  }
}