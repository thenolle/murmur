/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { ConversationItem } from '../../messages/query.ts'
import type { loader } from './page.server.ts'

function Row(props: { item: ConversationItem }): Child {
  const { item } = props
  return (
    <li class={`m-card ${item.unread ? 'm-unread' : ''}`}>
      <a href={`/messages/${item.id}`}><strong>{item.title}</strong>{item.kind === 'dm' ? ` @${item.handle ?? ''}` : ` (${item.kind})`}</a>
      <p class="m-muted">{item.preview.slice(0, 80)}{item.muted ? ' · muted' : ''}</p>
    </li>
  )
}

export default function MessagesPage(props: PageProps<ParamsOf<'/messages'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Messages</h1>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      {d.requests.length > 0 ? (
        <section class="m-stack">
          <h2>Requests</h2>
          <ul class="m-stack">{d.requests.map((item) => <Row item={item} />)}</ul>
        </section>
      ) : null}
      {d.chats.length === 0 ? <p class="m-card m-muted">No conversations yet. Start one below.</p> : null}
      <ul class="m-stack">{d.chats.map((item) => <Row item={item} />)}</ul>

      <form method="post" action="/messages/start" class="m-card m-stack">
        <h2>New message</h2>
        <input type="hidden" name="csrf" value={d.csrfToken} />
        <div class="m-field"><label for="handle">Bird handle</label><input id="handle" name="handle" maxlength="24" required /></div>
        <button class="m-button" type="submit">Start chat</button>
      </form>

      <form method="post" action="/messages/group" class="m-card m-stack">
        <h2>New group</h2>
        <input type="hidden" name="csrf" value={d.csrfToken} />
        <div class="m-field"><label for="title">Group name</label><input id="title" name="title" maxlength="60" required /></div>
        <div class="m-field"><label for="handles">Handles (separated by spaces or commas)</label><input id="handles" name="handles" required /></div>
        <button class="m-button" type="submit">Create group</button>
      </form>
    </main>
  )
}