import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { openHighlight } from '../../../stories/query.ts'
import { services } from '../../../runtime/services.ts'

type HighlightData = { highlight: NonNullable<ReturnType<typeof openHighlight>> }

export const loader: Loader<ParamsOf<'/highlights/[id]'>, HighlightData, Context> = (ctx) => {
  const highlight = openHighlight(services().db, viewerOf(ctx.context.request)?.user.id ?? null, ctx.params.id)
  return highlight ? { highlight } : notFound()
}