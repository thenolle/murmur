import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { shopList } from '../../economy/shop.ts'
import type { ShopEntry } from '../../economy/shop.ts'
import { economyText, wallet } from '../../economy/wallet.ts'
import { manifest, services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type ShopData = { csrfToken: string; error: string | null; balance: number; items: ShopEntry[]; rebirth: { price: number; count: number } }

export const loader: Loader<ParamsOf<'/shop'>, ShopData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fshop')
  const { db } = services()
  return {
    csrfToken: viewer.csrfToken, error: economyText(ctx.context.url.searchParams.get('error')),
    balance: wallet(db, viewer.user.id)?.balance ?? 0, ...shopList(db, manifest(), viewer.user.id)
  }
}