/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

const stamp = (at: number): string => new Date(at).toISOString().slice(0, 16).replace('T', ' ')

export default function ModPage(props: PageProps<ParamsOf<'/mod'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />
  return (
    <main class="m-shell m-stack">
      <h1>Moderation</h1>
      {d.admin ? <p><a href="/mod/filters">Filters</a></p> : null}
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      <h2>Reports ({d.queue.length})</h2>
      {d.queue.length === 0 ? <p class="m-card m-muted">The queue is empty.</p> : null}
      {d.queue.map((item) => (
        <article class="m-card m-stack">
          <strong>{item.targetType}: {item.preview}</strong>
          {item.context.map((line) => <span class="m-muted">{line}</span>)}
          <span class="m-muted">{item.count} report{item.count > 1 ? 's' : ''} · {item.priority} reporter{item.priority > 1 ? 's' : ''} · {item.reasons} · since {stamp(item.oldest)}</span>
          <form method="post" action="/mod/report" class="m-stack">
            {hidden('csrf', d.csrfToken)}{hidden('type', item.targetType)}{hidden('id', item.targetId)}
            <div class="m-field">
              <label for={`a-${item.targetId}`}>Decision</label>
              <select id={`a-${item.targetId}`} name="action">
                <option value="dismiss">Dismiss</option><option value="remove">Remove content</option><option value="blocklist">Remove and blocklist its images</option><option value="warn">Warn the bird</option>
                <option value="limit_no_post">Limit: no posting</option><option value="limit_no_message">Limit: no messages</option>
                <option value="limit_no_media">Limit: no media</option><option value="limit_slow_mode">Limit: slow mode</option>
                <option value="suspend">Suspend</option>{d.admin ? <option value="ban">Ban</option> : null}
              </select>
            </div>
            <div class="m-field"><label for={`n-${item.targetId}`}>Hours (limits) or days (suspend)</label><input id={`n-${item.targetId}`} name="amount" inputmode="numeric" maxlength="3" /></div>
            <div class="m-field"><label for={`r-${item.targetId}`}>Reason (shown to the bird)</label><input id={`r-${item.targetId}`} name="reason" maxlength="300" /></div>
            <button class="m-button" type="submit">Decide</button>
          </form>
        </article>
      ))}

      <h2>Appeals ({d.appeals.length})</h2>
      {d.appeals.map((appeal) => (
        <article class="m-card m-stack">
          <strong>@{appeal.handle} · {appeal.action}</strong>
          <span class="m-muted">{appeal.reason}</span>
          <p>{appeal.body}</p>
          <form method="post" action="/mod/appeal" class="m-stack">
            {hidden('csrf', d.csrfToken)}{hidden('id', appeal.id)}
            <div class="m-field"><label for={`ap-${appeal.id}`}>Note</label><input id={`ap-${appeal.id}`} name="resolution" maxlength="500" /></div>
            <div class="m-choice">
              <button class="m-button" type="submit" name="decision" value="overturn">Overturn</button>
              <button class="m-button" type="submit" name="decision" value="uphold">Uphold</button>
            </div>
          </form>
        </article>
      ))}

      <h2>Recent activity</h2>
      <ul class="m-stack">
        {d.audit.map((row) => <li><span class="m-muted">{stamp(row.createdAt)}</span> {row.actor !== null ? `@${row.actor}` : 'system'} · {row.action}{row.targetType !== null ? ` · ${row.targetType}` : ''}</li>)}
      </ul>
    </main>
  )
}