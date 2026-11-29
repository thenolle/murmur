import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { NestError } from '../nests/service.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { joinRegionChat, leaveRegionChat } from './chat.ts'

const codeOf = (error: unknown): string | null => (error instanceof NestError ? error.code : null)
const shape = v.object({ csrf: v.string(), slug: v.string({ max: 40 }) })

export function registerRegionRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/regions/chat/join', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, shape)
      return formOutcome(`/regions/${form.slug}`, () => `/messages/${joinRegionChat(db, viewer.user.id, form.slug)}`, codeOf)
    })

    .post('/regions/chat/leave', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, shape)
      return formOutcome(`/regions/${form.slug}`, () => leaveRegionChat(db, viewer.user.id, form.slug), codeOf)
    })
}