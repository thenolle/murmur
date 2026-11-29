import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { claimQuest } from './progress.ts'
import { buy } from './shop.ts'
import { EconomyError, claimDaily } from './wallet.ts'

const codeOf = (error: unknown): string | null => (error instanceof EconomyError ? error.code : null)
const csrf = v.object({ csrf: v.string() })

export function registerEconomyRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/wallet/daily', async (context) => {
      const viewer = requireViewer(context.request)
      await readForm(context.request, csrf)
      return formOutcome('/wallet', () => void claimDaily(db, viewer.user.id), codeOf)
    })

    .post('/quests/claim', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 60 }) }))
      return formOutcome('/wallet', () => void claimQuest(db, viewer.user.id, form.id), codeOf)
    })

    .post('/shop/buy', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), item: v.string({ max: 80 }) }))
      return formOutcome('/shop', () => {
        const kind = buy(db, viewer.user.id, form.item)
        return kind === 'rebirth' ? '/' : '/wardrobe'
      }, codeOf)
    })
}