import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { birdIndex, individualFor } from '../../birds/assign.ts'
import { clampInt, label } from '../../birds/format.ts'
import { suggestHandle } from '../../birds/handles.ts'
import { pickLocale } from '../../birds/locale.ts'
import { proposeNames } from '../../birds/names.ts'
import { getSpeciesDetail, listSpecies, namePool, userHash } from '../../birds/repo.ts'
import { manifest, services } from '../../runtime/services.ts'
import { previewAvatar } from '../../avatars/spec.ts'
import type { AvatarView } from '../../avatars/types.ts'

export const beforeLoad = signedIn

const errorMessages: Record<string, string> = {
  species_unknown: 'Pick a species from the list.',
  name_invalid: 'Names need 1 to 40 characters, with at least one letter or number.',
  handle_invalid: 'Handles use 3 to 24 lowercase letters, numbers or underscores.',
  handle_reserved: 'That handle is reserved.',
  handle_taken: 'That handle is already taken.',
  already_hatched: 'Your bird has already hatched.'
}

type WelcomeData = {
  csrfToken: string
  error: string | null
  round: number
  species: { id: string; name: string }[]
  selected: {
    id: string
    name: string
    scientificName: string
    family: string
    diet: string
    migration: string
    habitats: string[]
    regions: string[]
  } | null
  bird: { index: number; temperament: string; call: string; quirk: string; markings: string; eye: string; tuft: boolean } | null
  avatar: AvatarView | null
  proposals: string[]
  handleSuggestion: string
}

export const loader: Loader<ParamsOf<'/welcome'>, WelcomeData, Context> = (ctx) => {
  const request = ctx.context.request
  const viewer = viewerOf(request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fwelcome')
  if (viewer.user.status !== 'onboarding') return redirect('/')

  const { db } = services()
  const params = ctx.context.url.searchParams
  const locale = pickLocale(request.headers.get('accept-language'))
  const round = clampInt(params.get('round'), 0, 1000)
  const errorCode = params.get('error')
  const species = listSpecies(db, locale).map((entry) => ({ id: entry.id, name: entry.name }))

  const detail = getSpeciesDetail(db, params.get('species') ?? '', locale)
  const hash = userHash(db, viewer.user.id)
  const base = {
    csrfToken: viewer.csrfToken,
    error: errorCode !== null ? (errorMessages[errorCode] ?? null) : null,
    round,
    species
  }
  if (!detail || !hash) return { ...base, selected: null, bird: null, avatar: null, proposals: [], handleSuggestion: '' }

  const individual = individualFor(detail.id, birdIndex(hash, detail.id, detail.rosterSize))
  const proposals = proposeNames(namePool(db, detail.id), viewer.user.id, detail.id, round)
  return {
    ...base,
    selected: {
      id: detail.id,
      name: detail.name,
      scientificName: detail.scientificName,
      family: detail.family,
      diet: label(detail.diet),
      migration: label(detail.migration),
      habitats: detail.habitats.map(label),
      regions: detail.regions.map((region) => `${label(region.id)} (${region.presence})`)
    },
    bird: {
      index: individual.index,
      temperament: individual.temperament,
      call: individual.call,
      quirk: label(individual.quirk),
      markings: individual.markings,
      eye: individual.eye,
      tuft: individual.tuft
    },
    avatar: previewAvatar(manifest(), detail.id, detail.family, individual, detail.name),
    proposals,
    handleSuggestion: suggestHandle(db, proposals[0] ?? 'bird')
  }
}