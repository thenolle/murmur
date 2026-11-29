import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { achievementStatus, questStatus, refreshAchievements } from '../../economy/progress.ts'
import type { AchievementView, QuestView } from '../../economy/progress.ts'
import { dailyStatus, economyText, ledger, wallet } from '../../economy/wallet.ts'
import { services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type WalletData = {
  csrfToken: string; error: string | null; balance: number; lifetime: number; justEarned: number
  daily: { claimed: boolean; days: number; next: number }
  quests: QuestView[]; achievements: AchievementView[]
  history: { delta: number; balanceAfter: number; reason: string; createdAt: number }[]
}

export const loader: Loader<ParamsOf<'/wallet'>, WalletData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fwallet')
  const { db } = services()
  const id = viewer.user.id
  const now = Date.now()
  const justEarned = refreshAchievements(db, id, now).length
  const funds = wallet(db, id)
  return {
    csrfToken: viewer.csrfToken, error: economyText(ctx.context.url.searchParams.get('error')), justEarned,
    balance: funds?.balance ?? 0, lifetime: funds?.lifetime ?? 0, daily: dailyStatus(db, id, now),
    quests: questStatus(db, id, now), achievements: achievementStatus(db, id), history: ledger(db, id)
  }
}