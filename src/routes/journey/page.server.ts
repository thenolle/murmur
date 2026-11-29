import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { services } from '../../runtime/services.ts'
import { worldText } from '../../world/errors.ts'
import { currentSeason, ensureJourney, pastJourneys } from '../../world/seasons.ts'
import type { JourneyView, Season } from '../../world/seasons.ts'

export const beforeLoad = signedIn

type JourneyData = {
  csrfToken: string; error: string | null; now: number; season: Season
  journey: JourneyView | null; past: { season: string; from: string; to: string; arrivedAt: number }[]
}

export const loader: Loader<ParamsOf<'/journey'>, JourneyData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fjourney')
  const { db } = services()
  const now = Date.now()
  return {
    csrfToken: viewer.csrfToken, error: worldText(ctx.context.url.searchParams.get('error')), now,
    season: currentSeason(db, now), journey: ensureJourney(db, viewer.user.id, now), past: pastJourneys(db, viewer.user.id)
  }
}