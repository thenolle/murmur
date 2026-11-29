/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { notificationLink, notificationText } from '../../notifications/inbox.ts'
import type { loader } from './page.server.ts'

export default function NotificationsPage(props: PageProps<ParamsOf<'/notifications'>, LoaderData<typeof loader>>): Child {
  const { csrfToken, items, next } = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Alerts</h1>
      {items.length === 0 ? <p class="m-card m-muted">Nothing yet. When birds perch, reply or join your flock, you will see it here.</p> : null}
      {items.map((item) => {
        const iso = new Date(item.createdAt).toISOString()
        return (
          <article class={`m-card ${item.read ? '' : 'm-unread'}`}>
            <a href={notificationLink(item)}>{notificationText(item)}</a>
            <p class="m-muted"><time datetime={iso}>{iso.slice(0, 16).replace('T', ' ')}</time></p>
          </article>
        )
      })}
      {next !== null ? <a class="m-button" href={`/notifications?cursor=${encodeURIComponent(next)}`}>Older</a> : null}
      {items.length > 0 ? (
        <form method="post" action="/notifications/clear">
          <input type="hidden" name="csrf" value={csrfToken} />
          <button class="m-button" type="submit">Clear all</button>
        </form>
      ) : null}
    </main>
  )
}