/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function WalletPage(props: PageProps<ParamsOf<'/wallet'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const claim = (path: string, fields: Record<string, string>, label: string): Child => (
    <form method="post" action={path}>
      <input type="hidden" name="csrf" value={d.csrfToken} />
      {Object.entries(fields).map(([name, value]) => <input type="hidden" name={name} value={value} />)}
      <button class="m-button" type="submit">{label}</button>
    </form>
  )
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>{d.balance} feathers</h1>
        <p class="m-muted">{d.lifetime} earned in total · <a href="/shop">Visit the shop</a></p>
        {d.justEarned > 0 ? <p role="status">You earned {d.justEarned} new achievement{d.justEarned > 1 ? 's' : ''}!</p> : null}
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
        {d.daily.claimed
          ? <p class="m-muted">Daily feathers claimed. Come back tomorrow.</p>
          : claim('/wallet/daily', {}, `Claim ${d.daily.next} daily feathers${d.daily.days > 0 ? ` (${d.daily.days} day streak)` : ''}`)}
      </section>

      <section class="m-card m-stack">
        <h2>Quests</h2>
        {d.quests.map((quest) => (
          <div class="m-stack">
            <label for={`q-${quest.id}`}>{quest.title} <span class="m-muted">· {quest.kind} · {quest.reward} feathers</span></label>
            <progress id={`q-${quest.id}`} max={quest.target} value={quest.progress}>{quest.progress}/{quest.target}</progress>
            {quest.claimed ? <span class="m-muted">Claimed</span> : quest.claimable ? claim('/quests/claim', { id: quest.id }, 'Claim reward') : <span class="m-muted">{quest.progress}/{quest.target}</span>}
          </div>
        ))}
      </section>

      <section class="m-card m-stack">
        <h2>Achievements</h2>
        <ul class="m-stack">
          {d.achievements.map((item) => <li>{item.earned ? '✓ ' : ''}{item.title} <span class="m-muted">· {item.earned ? 'earned' : `${item.progress}/${item.atLeast}`} · {item.reward} feathers</span></li>)}
        </ul>
      </section>

      <section class="m-card m-stack">
        <h2>Recent activity</h2>
        {d.history.length === 0 ? <p class="m-muted">Nothing yet.</p> : null}
        <ul class="m-stack">
          {d.history.map((row) => <li>{row.delta > 0 ? '+' : ''}{row.delta} <span class="m-muted">· {row.reason} · balance {row.balanceAfter} · {new Date(row.createdAt).toISOString().slice(0, 10)}</span></li>)}
        </ul>
      </section>
    </main>
  )
}