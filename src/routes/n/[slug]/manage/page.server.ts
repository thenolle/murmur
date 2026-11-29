import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../../../auth/guards.ts'
import { viewerOf } from '../../../../auth/viewer.ts'
import { nestMembers, openNest } from '../../../../nests/query.ts'
import type { NestPage } from '../../../../nests/query.ts'
import { nestText } from '../../../../nests/service.ts'
import { listRegions } from '../../../../regions/query.ts'
import { services } from '../../../../runtime/services.ts'

export const beforeLoad = signedIn

type ManageData = {
  nest: NestPage; csrfToken: string; error: string | null; isOwner: boolean; regions: string[]
  members: { handle: string; name: string; role: string; status: string }[]
}

export const loader: Loader<ParamsOf<'/n/[slug]/manage'>, ManageData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const nest = viewer ? openNest(db, viewer.user.id, ctx.params.slug) : null
  if (!viewer || !nest || nest.me?.status !== 'active' || nest.me.role === 'member') return notFound()
  return {
    nest, csrfToken: viewer.csrfToken, error: nestText(ctx.context.url.searchParams.get('error')),
    isOwner: nest.me.role === 'owner', regions: listRegions(db).map((region) => region.slug), members: nestMembers(db, nest.id)
  }
}