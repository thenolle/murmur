import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { avatarForUser } from '../../avatars/spec.ts'
import type { AvatarView } from '../../avatars/types.ts'
import { evaluateUnlocks } from '../../avatars/unlocks.ts'
import { inventory } from '../../avatars/wardrobe.ts'
import type { InventoryItem } from '../../avatars/wardrobe.ts'
import { manifest, services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

const errorMessages: Record<string, string> = {
  not_owned: 'You do not own that item yet.',
  species_locked: 'That item belongs to another species.',
  unknown_cosmetic: 'That item does not exist.',
  unknown_slot: 'That slot does not exist.'
}

type WardrobeData = {
  csrfToken: string
  error: string | null
  avatar: AvatarView
  items: InventoryItem[]
}

export const loader: Loader<ParamsOf<'/wardrobe'>, WardrobeData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fwardrobe')
  if (viewer.user.status === 'onboarding') return redirect('/welcome')

  const { db } = services()
  const art = manifest()
  evaluateUnlocks(db, viewer.user.id)
  const avatar = avatarForUser(db, art, viewer.user.id)
  if (!avatar) return redirect('/welcome')
  const code = ctx.context.url.searchParams.get('error')
  return {
    csrfToken: viewer.csrfToken,
    error: code !== null ? (errorMessages[code] ?? null) : null,
    avatar,
    items: inventory(db, art, viewer.user.id)
  }
}