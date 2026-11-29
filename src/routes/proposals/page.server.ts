import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { hasRole, viewerOf } from '../../auth/viewer.ts'
import { services } from '../../runtime/services.ts'
import { proposalQueue, proposalText } from '../../species/proposals.ts'
import type { ProposalView } from '../../species/proposals.ts'

type QueueData = { csrfToken: string | null; staff: boolean; error: string | null; open: ProposalView[]; decided: ProposalView[] }

export const loader: Loader<ParamsOf<'/proposals'>, QueueData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  return {
    csrfToken: viewer?.csrfToken ?? null, staff: hasRole(viewer, 'moderator'),
    error: proposalText(ctx.context.url.searchParams.get('error')), ...proposalQueue(services().db, viewer?.user.id ?? null, null)
  }
}