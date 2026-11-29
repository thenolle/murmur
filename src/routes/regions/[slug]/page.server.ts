import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { nestText } from '../../../nests/service.ts'
import { openRegion } from '../../../regions/query.ts'
import type { RegionPage } from '../../../regions/query.ts'
import { services } from '../../../runtime/services.ts'

type RegionData = { region: RegionPage; csrfToken: string | null; error: string | null }

export const loader: Loader<ParamsOf<'/regions/[slug]'>, RegionData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const region = openRegion(services().db, viewer?.user.id ?? null, ctx.params.slug)
  return region ? { region, csrfToken: viewer?.csrfToken ?? null, error: nestText(ctx.context.url.searchParams.get('error')) } : notFound()
}