import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { hasRole, viewerOf } from '../../../auth/viewer.ts'
import { services } from '../../../runtime/services.ts'
import { proposalQueue, proposalText } from '../../../species/proposals.ts'
import type { ProposalView } from '../../../species/proposals.ts'
import { speciesPage, viewerLocale } from '../../../species/query.ts'
import type { SpeciesPage } from '../../../species/query.ts'

type Jsonify<T> = T extends string | number | boolean | null | undefined ? T
  : T extends readonly (infer U)[] ? Jsonify<U>[]
  : T extends object ? { [K in keyof T]: Jsonify<T[K]> }
  : T

type SpeciesData = { species: Jsonify<SpeciesPage>; csrfToken: string | null; staff: boolean; error: string | null; open: ProposalView[]; decided: ProposalView[] }

export const loader: Loader<ParamsOf<'/species/[id]'>, SpeciesData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const locale = viewerLocale(db, viewer?.user.id ?? null, ctx.context.request.headers.get('accept-language'))
  const species = speciesPage(db, viewer?.user.id ?? null, ctx.params.id, locale)
  if (!species) return notFound()
  return {
    species: species as unknown as Jsonify<SpeciesPage>, csrfToken: viewer?.csrfToken ?? null, staff: hasRole(viewer, 'moderator'),
    error: proposalText(ctx.context.url.searchParams.get('error')), ...proposalQueue(db, viewer?.user.id ?? null, species.id)
  }
}