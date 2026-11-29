import { json } from '@gambrel/core'
import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'
import { v } from '../runtime/validate.ts'
import { readBody } from '../security/body.ts'
import { GameError, startRun, submitRun } from './service.ts'

const startBody = v.object({ game: v.string({ min: 1, max: 40 }) })
const submitBody = v.object({
  run: v.string({ min: 1, max: 40 }),
  answers: v.optional(v.array(v.array(v.int({ min: 0, max: 3 }), { max: 30 }), { max: 30 })),
  reactions: v.optional(v.array(v.int({ min: 0, max: 5000 }), { max: 8 }))
})

function toAppError(error: unknown): unknown {
  if (!(error instanceof GameError)) return error
  if (error.code === 'unknown_game' || error.code === 'not_found') return new AppError('not_found', 'Not found')
  return new AppError('conflict', error.code, { code: error.code })
}

export function registerMinigameRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/api/minigames/start', async (context) => {
      const viewer = requireViewer(context.request)
      const body = await readBody(context.request, startBody, 1024)
      try {
        return json({ game: body.game, ...startRun(db, viewer.user.id, body.game) })
      } catch (error) {
        throw toAppError(error)
      }
    })

    .post('/api/minigames/submit', async (context) => {
      const viewer = requireViewer(context.request)
      const body = await readBody(context.request, submitBody, 8192)
      try {
        return json(submitRun(db, viewer.user.id, body.run, { answers: body.answers, reactions: body.reactions }))
      } catch (error) {
        throw toAppError(error)
      }
    })
}