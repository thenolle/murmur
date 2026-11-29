import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../auth/viewer.ts'
import { listRegions } from '../../regions/query.ts'
import { services } from '../../runtime/services.ts'
import { searchSpecies, viewerLocale } from '../../species/query.ts'
import type { SpeciesItem } from '../../species/query.ts'

type SpeciesListData = { q: string; region: string | null; page: number; regions: string[]; items: SpeciesItem[]; more: boolean }

export const loader: Loader<ParamsOf<'/species'>, SpeciesListData, Context> = (ctx) => {
  const { db } = services()
  const params = ctx.context.url.searchParams
  const regions = listRegions(db).map((region) => region.slug)
  const requested = params.get('region')
  const region = requested !== null && regions.includes(requested) ? requested : null
  const q = (params.get('q') ?? '').trim().slice(0, 60)
  const page = Math.min(Math.max(Number(params.get('page')) || 0, 0), 200)
  const locale = viewerLocale(db, viewerOf(ctx.context.request)?.user.id ?? null, ctx.context.request.headers.get('accept-language'))
  return { q, region, page, regions, ...searchSpecies(db, locale, { q, region }, page) }
}