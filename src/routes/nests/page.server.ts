import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../auth/viewer.ts'
import { listNests, myNests } from '../../nests/query.ts'
import type { NestSummary } from '../../nests/query.ts'
import { nestText } from '../../nests/service.ts'
import { listRegions } from '../../regions/query.ts'
import { services } from '../../runtime/services.ts'

type NestsData = {
  csrfToken: string | null; error: string | null; region: string | null
  nests: NestSummary[]; mine: (NestSummary & { role: string; status: string })[]; regions: string[]
}

export const loader: Loader<ParamsOf<'/nests'>, NestsData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const params = ctx.context.url.searchParams
  const regions = listRegions(db).map((region) => region.slug)
  const requested = params.get('region')
  const region = requested !== null && regions.includes(requested) ? requested : null
  return {
    csrfToken: viewer?.csrfToken ?? null, error: nestText(params.get('error')), region, regions,
    nests: listNests(db, viewer?.user.id ?? null, region), mine: viewer ? myNests(db, viewer.user.id) : []
  }
}