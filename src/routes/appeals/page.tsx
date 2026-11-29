/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

const day = (at: number): string => new Date(at).toISOString().slice(0, 10)

export default function AppealsPage(props: PageProps<ParamsOf<'/appeals'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Your account standing</h1>
      {d.status === 'suspended' ? <p class="m-card" role="status">Your account is suspended. You can still read and send appeals.</p> : null}
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      {d.actions.length === 0 ? <p class="m-card m-muted">Nothing here. Your account is in good standing.</p> : null}
      {d.actions.map((item) => (
        <article class="m-card m-stack">
          <strong>{item.action}{item.reverted ? ' (reversed)' : ''}</strong>
          <span class="m-muted">{day(item.createdAt)}{item.expiresAt !== null ? ` · until ${day(item.expiresAt)}` : ''} · {item.reason}</span>
          {item.appeal !== null ? <span class="m-muted">Appeal: {item.appeal}</span> : null}
          {item.appeal === null && !item.reverted ? (
            <form method="post" action="/appeals/create" class="m-stack">
              <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="action" value={item.id} />
              <div class="m-field"><label for={`a-${item.id}`}>Why should this be reversed?</label><textarea id={`a-${item.id}`} name="body" rows="3" maxlength="1000" required></textarea></div>
              <button class="m-button" type="submit">Appeal</button>
            </form>
          ) : null}
        </article>
      ))}
    </main>
  )
}