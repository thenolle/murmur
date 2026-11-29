import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../auth/viewer.ts'
import { services } from '../../runtime/services.ts'
import { games } from '../../minigames/games.ts'
import { MINIGAME_DAILY_CAP, bestScore, earnedToday } from '../../minigames/service.ts'

type GamesData = { signedIn: boolean; earned: number; cap: number; games: { id: string; title: string; blurb: string; best: number | null }[] }

export const loader: Loader<ParamsOf<'/minigames'>, GamesData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  const { db } = services()
  return {
    signedIn: viewer !== null, cap: MINIGAME_DAILY_CAP, earned: viewer ? earnedToday(db, viewer.user.id) : 0,
    games: games.map((game) => ({ id: game.id, title: game.title, blurb: game.blurb, best: viewer ? bestScore(db, viewer.user.id, game.id) : null }))
  }
}