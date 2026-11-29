import type { Context } from '@gambrel/core'
import { notFound } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../../../auth/viewer.ts'
import { gameOf } from '../../../minigames/games.ts'
import { board } from '../../../minigames/service.ts'
import type { BoardRow } from '../../../minigames/service.ts'
import { services } from '../../../runtime/services.ts'

type GameData = { id: string; title: string; blurb: string; signedIn: boolean; boards: { label: string; rows: BoardRow[] }[] }

export const loader: Loader<ParamsOf<'/minigames/[id]'>, GameData, Context> = (ctx) => {
  const game = gameOf(ctx.params.id)
  if (!game) return notFound()
  const { db } = services()
  const now = Date.now()
  return {
    id: game.id, title: game.title, blurb: game.blurb, signedIn: viewerOf(ctx.context.request) !== null,
    boards: [
      { label: 'Today', rows: board(db, game.id, 'day', now) },
      { label: 'This week', rows: board(db, game.id, 'week', now) },
      { label: 'All time', rows: board(db, game.id, 'all', now) }
    ]
  }
}