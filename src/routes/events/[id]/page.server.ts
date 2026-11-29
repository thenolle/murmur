import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { hasRole, viewerOf } from '../../../auth/viewer.ts'
import { eventById } from '../../../events/query.ts'
import type { EventCard } from '../../../events/query.ts'
import { eventText } from '../../../events/service.ts'
import { services } from '../../../runtime/services.ts'

type EventData = { event: EventCard; csrfToken: string | null; canCancel: boolean; error: string | null }

export const loader: Loader<ParamsOf<'/events/[id]'>, EventData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const event = eventById(services().db, viewer?.user.id ?? null, ctx.params.id, Date.now())
  if (!event) return notFound()
  return {
    event, csrfToken: viewer?.csrfToken ?? null, error: eventText(ctx.context.url.searchParams.get('error')),
    canCancel: viewer !== null && (hasRole(viewer, 'moderator') || event.hostId === viewer.user.id)
  }
}