import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../auth/viewer.ts'
import { searchPeople, searchTags } from '../../posts/discover.ts'
import { searchPosts } from '../../posts/query.ts'
import type { PostView } from '../../posts/query.ts'
import { manifest, services } from '../../runtime/services.ts'
import type { Person } from '../../social/graph.ts'

type SearchData = {
  q: string
  type: 'posts' | 'birds' | 'tags'
  csrfToken: string | null
  posts: PostView[]
  next: string | null
  people: Person[]
  tags: string[]
}

export const loader: Loader<ParamsOf<'/search'>, SearchData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const params = ctx.context.url.searchParams
  const q = (params.get('q') ?? '').trim().slice(0, 100)
  const raw = params.get('type')
  const type = raw === 'birds' || raw === 'tags' ? raw : 'posts'
  const id = viewer?.user.id ?? null
  const page = type === 'posts' ? searchPosts(db, manifest(), id, q, params.get('cursor')) : { items: [], next: null }
  return {
    q, type, csrfToken: viewer?.csrfToken ?? null,
    posts: page.items, next: page.next,
    people: type === 'birds' ? searchPeople(db, id, q) : [],
    tags: type === 'tags' ? searchTags(db, q) : []
  }
}