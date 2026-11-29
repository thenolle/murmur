import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { WorldError } from './errors.ts'
import { setNote } from './lifelist.ts'
import { skipJourney } from './seasons.ts'

const codeOf = (error: unknown): string | null => (error instanceof WorldError ? error.code : null)

export function registerWorldRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/journey/skip', async (context) => {
      const viewer = requireViewer(context.request)
      await readForm(context.request, v.object({ csrf: v.string() }))
      return formOutcome('/journey', () => skipJourney(db, viewer.user.id), codeOf)
    })

    .post('/life-list/note', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), species: v.string({ max: 80 }), note: v.string({ max: 600, trim: false }) }))
      return formOutcome('/life-list', () => setNote(db, viewer.user.id, form.species, form.note), codeOf)
    })
}