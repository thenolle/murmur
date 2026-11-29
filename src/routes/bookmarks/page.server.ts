import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { bookmarkedPosts } from '../../posts/query.ts'
import type { PostView } from '../../posts/query.ts'
import { manifest, services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type BookmarkData = { csrfToken: string; posts: PostView[]; next: string | null }

export const loader: Loader<ParamsOf<'/bookmarks'>, BookmarkData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fbookmarks')
  const page = bookmarkedPosts(services().db, manifest(), viewer.user.id, ctx.context.url.searchParams.get('cursor'))
  return { csrfToken: viewer.csrfToken, posts: page.items, next: page.next }
}