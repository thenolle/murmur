/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { reactionKeys } from '../../../messages/service.ts'
import type { loader } from './page.server.ts'

const glyph: Record<string, string> = { heart: '❤️', laugh: '😂', like: '👍', wow: '😮', sad: '😢', thanks: '🙏' }

function Post(props: { csrf: string; path: string; fields: Record<string, string>; label: string }): Child {
  return (
    <form method="post" action={props.path}>
      <input type="hidden" name="csrf" value={props.csrf} />
      {Object.entries(props.fields).map(([name, value]) => <input type="hidden" name={name} value={value} />)}
      <button class="m-button" type="submit">{props.label}</button>
    </form>
  )
}

export default function ThreadPage(props: PageProps<ParamsOf<'/messages/[id]'>, LoaderData<typeof loader>>): Child {
  const { csrfToken, error, thread, replyTo, uploads } = props.data
  const base = `/messages/${thread.id}`
  const lastMine = [...thread.messages].reverse().find((message) => message.mine)
  const seen = lastMine !== undefined && thread.seenUpTo !== null && lastMine.id <= thread.seenUpTo
  return (
    <main class="m-shell m-stack">
      <p><a href="/messages">All messages</a></p>
      <h1>{thread.title}</h1>
      {thread.handle !== null ? <p class="m-muted"><a href={`/u/${thread.handle}`}>@{thread.handle}</a></p> : null}
      {error !== null ? <p class="m-error" role="alert">{error}</p> : null}

      {thread.myStatus === 'requested' ? (
        <section class="m-card m-stack">
          <p>This bird wants to message you.</p>
          <div class="m-choice">
            <Post csrf={csrfToken} path="/messages/accept" fields={{ id: thread.id }} label="Accept" />
            <Post csrf={csrfToken} path="/messages/decline" fields={{ id: thread.id }} label="Decline" />
          </div>
        </section>
      ) : null}

      {thread.older !== null ? <a class="m-button" href={`${base}?before=${thread.older}`}>Earlier messages</a> : null}
      <div class="m-thread" id="thread" data-conversation={thread.id}>
        {thread.messages.map((message) => (
          <article class={`m-bubble ${message.mine ? 'mine' : ''}`}>
            {!message.mine && thread.kind !== 'dm' && message.sender !== null ? <span class="m-bubble-meta">@{message.sender.handle}</span> : null}
            {message.replyTo !== null ? <span class="m-bubble-meta">Replying to {message.replyTo.handle ?? 'someone'}: {message.replyTo.snippet}</span> : null}
            {message.deleted ? <em>Message deleted</em> : <span class="m-body">{message.body}</span>}
            {message.media !== null && message.media.kind === 'image' ? <img src={`/media/${message.media.id}/thumb`} alt={message.media.alt} loading="lazy" /> : null}
            {message.media !== null && message.media.kind === 'video' ? <video controls preload="metadata" poster={`/media/${message.media.id}/poster`} src={`/media/${message.media.id}/full`} aria-label={message.media.alt}></video> : null}
            {message.media !== null && message.media.kind === 'audio' ? <audio controls preload="none" src={`/media/${message.media.id}/full`} aria-label={message.media.alt}></audio> : null}
            {message.reactions.length > 0 ? <span>{message.reactions.map((r) => `${glyph[r.reaction] ?? r.reaction} ${r.count}${r.mine ? '*' : ''}`).join('  ')}</span> : null}
            <span class="m-bubble-meta">
              {new Date(message.createdAt).toISOString().slice(11, 16)}{message.edited ? ' · edited' : ''}
              {message === lastMine && seen ? ' · seen' : ''}
            </span>
            {!message.deleted && thread.myStatus === 'active' ? (
              <details>
                <summary>Actions</summary>
                <div class="m-post-actions">
                  <a href={`${base}?reply=${message.id}`}>Reply</a>
                  {!message.mine ? <a href={`/report?type=message&id=${message.id}`}>Report</a> : null}
                  {reactionKeys.map((key) => <Post csrf={csrfToken} path="/messages/react" fields={{ id: message.id, conversation: thread.id, reaction: key }} label={glyph[key] ?? key} />)}
                  {message.mine || thread.isOwner ? <Post csrf={csrfToken} path="/messages/delete" fields={{ id: message.id, conversation: thread.id }} label="Delete" /> : null}
                </div>
                {message.mine && message.body !== '' ? (
                  <form method="post" action="/messages/edit" class="m-stack">
                    <input type="hidden" name="csrf" value={csrfToken} />
                    <input type="hidden" name="id" value={message.id} />
                    <input type="hidden" name="conversation" value={thread.id} />
                    <textarea name="body" rows="2" maxlength="2000">{message.body}</textarea>
                    <button class="m-button" type="submit">Save edit</button>
                  </form>
                ) : null}
              </details>
            ) : null}
          </article>
        ))}
      </div>

      {thread.myStatus === 'active' ? (
        <form method="post" action="/messages/send" class="m-card m-stack">
          <input type="hidden" name="csrf" value={csrfToken} />
          <input type="hidden" name="id" value={thread.id} />
          {replyTo !== null ? <input type="hidden" name="reply" value={replyTo} /> : null}
          {replyTo !== null ? <p class="m-muted">Replying to a message. <a href={base}>Cancel</a></p> : null}
          <div class="m-field"><label for="body">Message</label><textarea id="body" name="body" rows="2" maxlength="2000"></textarea></div>
          {uploads.length > 0 ? (
            <details>
              <summary>Attach an upload</summary>
              {uploads.map((item) => <label class="m-choice"><input type="radio" name="media" value={item.id} /> {item.kind}: {item.alt || item.id}</label>)}
            </details>
          ) : null}
          <button class="m-button" type="submit">Send</button>
        </form>
      ) : null}

      <section class="m-card m-stack">
        <h2>Conversation</h2>
        <div class="m-choice">
          <Post csrf={csrfToken} path="/messages/mute" fields={{ id: thread.id, length: thread.muted ? 'off' : '8h' }} label={thread.muted ? 'Unmute' : 'Mute 8 hours'} />
          {thread.myStatus === 'active' && (thread.kind === 'dm' || thread.kind === 'group') ? <Post csrf={csrfToken} path="/messages/leave" fields={{ id: thread.id }} label="Leave" /> : null}
        </div>
        {thread.kind === 'group' ? (
          <ul class="m-stack">
            {thread.members.map((member) => (
              <li class="m-choice">
                <a href={`/u/${member.handle}`}>@{member.handle}</a> {member.role === 'owner' ? '(owner)' : ''}
                {thread.isOwner && member.role !== 'owner' ? <Post csrf={csrfToken} path="/messages/remove" fields={{ id: thread.id, handle: member.handle }} label="Remove" /> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {thread.kind === 'group' && thread.isOwner ? (
          <form method="post" action="/messages/add" class="m-stack">
            <input type="hidden" name="csrf" value={csrfToken} />
            <input type="hidden" name="id" value={thread.id} />
            <div class="m-field"><label for="handle">Add a bird</label><input id="handle" name="handle" maxlength="24" required /></div>
            <button class="m-button" type="submit">Add</button>
          </form>
        ) : null}
      </section>
    </main>
  )
}