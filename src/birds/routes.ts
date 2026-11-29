import { json } from '@gambrel/core'
import type { App } from '@gambrel/core'
import { redirectTo } from '../auth/http.ts'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'
import { v } from '../runtime/validate.ts'
import { readBody, readForm } from '../security/body.ts'
import { clampInt } from './format.ts'
import { isLocale, pickLocale } from './locale.ts'
import { proposeNames } from './names.ts'
import { BirdError, changeSpeciesOnce, completeOnboarding } from './profiles.ts'
import { getSpeciesDetail, listSpecies, namePool, speciesExists } from './repo.ts'

const welcomeForm = v.object({
  csrf: v.string(),
  species: v.string({ max: 80 }),
  pick: v.optional(v.string({ max: 80 })),
  custom: v.optional(v.string({ max: 200 })),
  handle: v.string({ max: 40 })
})

const changeBody = v.object({ species: v.string({ min: 1, max: 80 }) })

function localeFor(request: Request, param: string | null): string {
  if (param === null) return pickLocale(request.headers.get('accept-language'))
  if (!isLocale(param)) throw new AppError('bad_request', 'Unsupported locale')
  return param
}

function toAppError(error: unknown): unknown {
  if (!(error instanceof BirdError)) return error
  if (error.code === 'species_unknown') return new AppError('not_found', 'Unknown species')
  if (error.code === 'not_hatched') return new AppError('forbidden', 'Hatch your bird first')
  return new AppError('conflict', error.code, { code: error.code })
}

export function registerBirdRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .get('/api/species', (context) => {
      const locale = localeFor(context.request, context.url.searchParams.get('locale'))
      return json({ locale, species: listSpecies(db, locale) })
    })

    .get('/api/species/:id', (context) => {
      const locale = localeFor(context.request, context.url.searchParams.get('locale'))
      const detail = getSpeciesDetail(db, context.params.id, locale)
      if (!detail) throw new AppError('not_found', 'Unknown species')
      return json(detail)
    })

    .get('/api/names', (context) => {
      const viewer = requireViewer(context.request)
      const species = context.url.searchParams.get('species') ?? ''
      if (!speciesExists(db, species)) throw new AppError('not_found', 'Unknown species')
      const round = clampInt(context.url.searchParams.get('round'), 0, 1000)
      return json({ round, names: proposeNames(namePool(db, species), viewer.user.id, species, round) })
    })

    .post('/welcome/hatch', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, welcomeForm)
      const custom = form.custom?.trim() ?? ''
      const name = custom.length > 0 ? custom : (form.pick ?? '')
      const locale = pickLocale(context.request.headers.get('accept-language'))
      try {
        completeOnboarding(db, viewer.user.id, { speciesId: form.species, name, handle: form.handle, locale })
        return redirectTo('/', [], 303)
      } catch (error) {
        if (!(error instanceof BirdError)) throw error
        const target = `/welcome?species=${encodeURIComponent(form.species)}&error=${error.code}`
        return redirectTo(target, [], 303)
      }
    })

    .post('/api/me/species', async (context) => {
      const viewer = requireViewer(context.request)
      const body = await readBody(context.request, changeBody)
      try {
        const result = changeSpeciesOnce(db, viewer.user.id, body.species)
        return json({ ok: true, speciesId: result.speciesId, index: result.index })
      } catch (error) {
        throw toAppError(error)
      }
    })
}