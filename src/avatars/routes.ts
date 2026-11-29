import { json } from '@gambrel/core'
import type { App } from '@gambrel/core'
import { redirectTo } from '../auth/http.ts'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'
import type { ArtStore } from '../runtime/services.ts'
import { v } from '../runtime/validate.ts'
import { readBody, readForm } from '../security/body.ts'
import { evaluateUnlocks } from './unlocks.ts'
import { WardrobeError, equip, inventory, unequip } from './wardrobe.ts'

const equipBody = v.object({ cosmeticId: v.string({ min: 1, max: 80 }) })
const unequipBody = v.object({ slot: v.string({ min: 1, max: 40 }) })
const equipForm = v.object({ csrf: v.string(), cosmeticId: v.string({ max: 80 }) })
const unequipForm = v.object({ csrf: v.string(), slot: v.string({ max: 40 }) })

function toAppError(error: unknown): unknown {
  if (!(error instanceof WardrobeError)) return error
  if (error.code === 'unknown_cosmetic') return new AppError('not_found', 'Unknown cosmetic')
  if (error.code === 'unknown_slot') return new AppError('bad_request', 'Unknown slot')
  return new AppError('forbidden', error.code)
}

export function registerAvatarRoutes(app: App, deps: { readonly db: Db; readonly art: ArtStore }): App {
  const { db, art } = deps

  return app
    .get('/api/me/inventory', (context) => {
      const viewer = requireViewer(context.request)
      evaluateUnlocks(db, viewer.user.id)
      return json({ items: inventory(db, art.get(), viewer.user.id) })
    })

    .post('/api/me/equip', async (context) => {
      const viewer = requireViewer(context.request)
      const body = await readBody(context.request, equipBody)
      try {
        equip(db, viewer.user.id, body.cosmeticId)
      } catch (error) {
        throw toAppError(error)
      }
      return json({ ok: true })
    })

    .post('/api/me/unequip', async (context) => {
      const viewer = requireViewer(context.request)
      const body = await readBody(context.request, unequipBody)
      try {
        unequip(db, viewer.user.id, body.slot)
      } catch (error) {
        throw toAppError(error)
      }
      return json({ ok: true })
    })

    .post('/wardrobe/equip', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, equipForm)
      try {
        equip(db, viewer.user.id, form.cosmeticId)
        return redirectTo('/wardrobe', [], 303)
      } catch (error) {
        if (!(error instanceof WardrobeError)) throw error
        return redirectTo(`/wardrobe?error=${error.code}`, [], 303)
      }
    })

    .post('/wardrobe/unequip', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, unequipForm)
      try {
        unequip(db, viewer.user.id, form.slot)
        return redirectTo('/wardrobe', [], 303)
      } catch (error) {
        if (!(error instanceof WardrobeError)) throw error
        return redirectTo(`/wardrobe?error=${error.code}`, [], 303)
      }
    })
}