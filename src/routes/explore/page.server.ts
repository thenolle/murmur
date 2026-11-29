import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../auth/viewer.ts'
import { suggestedBirds, trendingTags } from '../../posts/discover.ts'
import type { TrendingTag } from '../../posts/discover.ts'
import { hotPosts } from '../../posts/query.ts'
import type { PostView } from '../../posts/query.ts'
import { manifest, services } from '../../runtime/services.ts'
import type { Person } from '../../social/graph.ts'

type ExploreData = { csrfToken: string | null; tags: TrendingTag[]; people: Person[]; hot: PostView[] }

export const loader: Loader<ParamsOf<'/explore'>, ExploreData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const id = viewer?.user.id ?? null
  return {
    csrfToken: viewer?.csrfToken ?? null,
    tags: trendingTags(db),
    people: id === null ? [] : suggestedBirds(db, id),
    hot: hotPosts(db, manifest(), id)
  }
}