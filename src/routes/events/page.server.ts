import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { hasRole, viewerOf } from '../../auth/viewer.ts'
import { listEvents, myEvents } from '../../events/query.ts'
import type { EventCard } from '../../events/query.ts'
import { eventText } from '../../events/service.ts'
import { myNests } from '../../nests/query.ts'
import { listRegions } from '../../regions/query.ts'
import { services } from '../../runtime/services.ts'

type EventsData = {
  csrfToken: string | null; staff: boolean; error: string | null; region: string | null; regions: string[]
  events: EventCard[]; mine: EventCard[]; hostNests: string[]
}

export const loader: Loader<ParamsOf<'/events'>, EventsData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  const now = Date.now()
  const regions = listRegions(db).map((region) => region.slug)
  const requested = ctx.context.url.searchParams.get('region')
  const region = requested !== null && regions.includes(requested) ? requested : null
  return {
    csrfToken: viewer?.csrfToken ?? null, staff: hasRole(viewer, 'moderator'), error: eventText(ctx.context.url.searchParams.get('error')),
    region, regions, events: listEvents(db, viewer?.user.id ?? null, region, now),
    mine: viewer ? myEvents(db, viewer.user.id, now) : [],
    hostNests: viewer ? myNests(db, viewer.user.id).filter((nest) => nest.status === 'active' && (nest.role === 'owner' || nest.role === 'moderator')).map((nest) => nest.slug) : []
  }
}