import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { services } from '../../runtime/services.ts'
import { viewerLocale } from '../../species/query.ts'
import { worldText } from '../../world/errors.ts'
import { lifeList } from '../../world/lifelist.ts'
import type { LifeEntry } from '../../world/lifelist.ts'

export const beforeLoad = signedIn

type LifeData = { csrfToken: string; error: string | null; entries: LifeEntry[]; seen: number; total: number }

export const loader: Loader<ParamsOf<'/life-list'>, LifeData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Flife-list')
  const { db } = services()
  const locale = viewerLocale(db, viewer.user.id, ctx.context.request.headers.get('accept-language'))
  return { csrfToken: viewer.csrfToken, error: worldText(ctx.context.url.searchParams.get('error')), ...lifeList(db, viewer.user.id, locale) }
}