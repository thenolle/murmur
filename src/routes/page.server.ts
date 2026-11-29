import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { viewerOf } from '../auth/viewer.ts'
import { avatarForUser } from '../avatars/spec.ts'
import type { AvatarView } from '../avatars/types.ts'
import { evaluateUnlocks } from '../avatars/unlocks.ts'
import { label } from '../birds/format.ts'
import { pickLocale } from '../birds/locale.ts'
import { getProfileSummary } from '../birds/repo.ts'
import { manifest, services } from '../runtime/services.ts'

type HomeData = {
  viewer: { id: string; email: string; role: string; csrfToken: string } | null
  bird: { name: string; handle: string; species: string; temperament: string; call: string; quirk: string; rebirths: number } | null
  avatar: AvatarView | null
}

export const loader: Loader<ParamsOf<'/'>, HomeData, Context> = (ctx) => {
  const request = ctx.context.request
  const viewer = viewerOf(request)
  if (!viewer) return { viewer: null, bird: null, avatar: null }
  if (viewer.user.status === 'onboarding') return redirect('/welcome')

  const { db } = services()
  evaluateUnlocks(db, viewer.user.id)
  const profile = getProfileSummary(db, viewer.user.id, pickLocale(request.headers.get('accept-language')))
  return {
    viewer: { id: viewer.user.id, email: viewer.user.email, role: viewer.user.role, csrfToken: viewer.csrfToken },
    bird: profile
      ? {
          name: profile.displayName,
          handle: profile.handle,
          species: profile.speciesName,
          temperament: profile.individual.temperament,
          call: profile.individual.call,
          quirk: label(profile.individual.quirk),
          rebirths: profile.rebirths
        }
      : null,
    avatar: avatarForUser(db, manifest(), viewer.user.id)
  }
}