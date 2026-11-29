import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../../auth/guards.ts'
import { viewerOf } from '../../../auth/viewer.ts'
import { moderationText } from '../../../moderation/errors.ts'
import { listRules, matchRules } from '../../../moderation/filters.ts'
import type { Rule } from '../../../moderation/filters.ts'
import { listBlocked } from '../../../moderation/blocklist.ts'
import type { BlockedItem } from '../../../moderation/blocklist.ts'
import { services } from '../../../runtime/services.ts'

export const beforeLoad = signedIn

type FilterData = { csrfToken: string; error: string | null; rules: Rule[]; tried: string; matched: Rule[]; blocked: BlockedItem[] }

export const loader: Loader<ParamsOf<'/mod/filters'>, FilterData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer || viewer.user.role !== 'admin') return notFound()
  const { db } = services()
  const tried = (ctx.context.url.searchParams.get('try') ?? '').slice(0, 500)
  return {
    csrfToken: viewer.csrfToken, error: moderationText(ctx.context.url.searchParams.get('error')), rules: listRules(db), tried,
    blocked: listBlocked(db),
    matched: tried === '' ? [] : [...matchRules(db, tried, 'posts'), ...matchRules(db, tried, 'messages')]
  }
}