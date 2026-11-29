/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

const day = (at: number): string => new Date(at).toISOString().slice(0, 10)

export default function ModUserPage(props: PageProps<ParamsOf<'/mod/u/[handle]'>, LoaderData<typeof loader>>): Child {
  const { file, csrfToken, admin } = props.data
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />
  return (
    <main class="m-shell m-stack">
      <p><a href="/mod">Moderation</a></p>
      <section class="m-card m-stack">
        <h1>@{file.handle}</h1>
        <p class="m-muted">{file.name} · {file.role} · {file.status} · {file.points} strike point{file.points === 1 ? '' : 's'}</p>
        {file.limits.length > 0 ? <p>Limits: {file.limits.map((limit) => `${limit.kind}${limit.expiresAt !== null ? ` until ${day(limit.expiresAt)}` : ''}`).join(', ')}</p> : null}
        {props.data.error !== null ? <p class="m-error" role="alert">{props.data.error}</p> : null}
      </section>

      <form method="post" action="/mod/user" class="m-card m-stack">
        {hidden('csrf', csrfToken)}{hidden('handle', file.handle)}
        <h2>Act on this bird</h2>
        <div class="m-field">
          <label for="action">Action</label>
          <select id="action" name="action">
            <option value="note">Internal note</option><option value="warn">Warn</option>
            <option value="limit_no_post">Limit: no posting</option><option value="limit_no_message">Limit: no messages</option>
            <option value="limit_no_media">Limit: no media</option><option value="limit_slow_mode">Limit: slow mode</option>
            <option value="suspend">Suspend</option>{admin ? <option value="ban">Ban</option> : null}
          </select>
        </div>
        <div class="m-field"><label for="amount">Hours (limits) or days (suspend)</label><input id="amount" name="amount" inputmode="numeric" maxlength="3" /></div>
        <div class="m-field"><label for="reason">Reason</label><input id="reason" name="reason" maxlength="300" required /></div>
        <button class="m-button" type="submit">Apply</button>
      </form>

      {admin && file.role !== 'admin' ? (
        <form method="post" action="/mod/role" class="m-card m-choice">
          {hidden('csrf', csrfToken)}{hidden('handle', file.handle)}
          <label for="role">Role</label>
          <select id="role" name="role"><option value="user" selected={file.role === 'user'}>User</option><option value="moderator" selected={file.role === 'moderator'}>Moderator</option></select>
          <button class="m-button" type="submit">Set role</button>
        </form>
      ) : null}

      <h2>History</h2>
      {file.actions.map((item) => (
        <article class="m-card m-stack">
          <strong>{item.action}{item.reverted ? ' (reversed)' : ''}</strong>
          <span class="m-muted">{day(item.createdAt)} · {item.automated ? 'automatic' : `@${item.by ?? 'unknown'}`}{item.expiresAt !== null ? ` · until ${day(item.expiresAt)}` : ''} · {item.reason}</span>
          {!item.reverted && item.action !== 'note' ? (
            <form method="post" action="/mod/restore">
              {hidden('csrf', csrfToken)}{hidden('id', item.id)}{hidden('back', `/mod/u/${file.handle}`)}
              <button class="m-button" type="submit">Reverse</button>
            </form>
          ) : null}
        </article>
      ))}
    </main>
  )
}