import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { hasRole, viewerOf } from '../../auth/viewer.ts'
import { openAppeals } from '../../moderation/appeals.ts'
import type { OpenAppeal } from '../../moderation/appeals.ts'
import { moderationText } from '../../moderation/errors.ts'
import { recentAudit } from '../../moderation/query.ts'
import type { AuditRow } from '../../moderation/query.ts'
import { reportQueue } from '../../moderation/reports.ts'
import type { QueueItem } from '../../moderation/reports.ts'
import { services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type ModData = { csrfToken: string; admin: boolean; error: string | null; queue: QueueItem[]; appeals: OpenAppeal[]; audit: AuditRow[] }

export const loader: Loader<ParamsOf<'/mod'>, ModData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer || !hasRole(viewer, 'moderator')) return notFound()
  const { db } = services()
  return {
    csrfToken: viewer.csrfToken, admin: viewer.user.role === 'admin', error: moderationText(ctx.context.url.searchParams.get('error')),
    queue: reportQueue(db), appeals: openAppeals(db), audit: recentAudit(db)
  }
}