/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../../components/PostCard.tsx'
import { regionName } from '../../../regions/query.ts'
import type { loader } from './page.server.ts'

function Action(props: { csrf: string; path: string; slug: string; label: string }): Child {
  return (
    <form method="post" action={props.path}>
      <input type="hidden" name="csrf" value={props.csrf} /><input type="hidden" name="slug" value={props.slug} />
      <button class="m-button" type="submit">{props.label}</button>
    </form>
  )
}

export default function NestPageView(props: PageProps<ParamsOf<'/n/[slug]'>, LoaderData<typeof loader>>): Child {
  const { nest, csrfToken, error, posts, next } = props.data
  const back = `/n/${nest.slug}`
  const active = nest.me?.status === 'active'
  const staff = active && nest.me?.role !== 'member'
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>{nest.name}</h1>
        <p class="m-muted">{nest.members} birds · {nest.visibility} · by <a href={`/u/${nest.ownerHandle}`}>@{nest.ownerHandle}</a>{nest.region !== null ? <> · <a href={`/regions/${nest.region}`}>{regionName(nest.region)}</a></> : null}</p>
        {nest.description !== '' ? <p class="m-body">{nest.description}</p> : null}
        {error !== null ? <p class="m-error" role="alert">{error}</p> : null}
        <div class="m-choice">
          {csrfToken !== null && nest.me === null && nest.visibility !== 'private' ? <Action csrf={csrfToken} path="/nests/join" slug={nest.slug} label={nest.visibility === 'public' ? 'Join' : 'Request to join'} /> : null}
          {nest.me?.status === 'pending' ? <span class="m-muted">Request sent</span> : null}
          {csrfToken !== null && nest.me !== null && nest.me.role !== 'owner' && nest.me.status !== 'banned' ? <Action csrf={csrfToken} path="/nests/leave" slug={nest.slug} label="Leave" /> : null}
          {nest.chatId !== null ? <a class="m-button" href={`/messages/${nest.chatId}`}>Chat room</a> : null}
          {staff ? <a class="m-button" href={`${back}/manage`}>Manage</a> : null}
        </div>
        {nest.rules.length > 0 ? (
          <details>
            <summary>Rules ({nest.rules.length})</summary>
            <ol>{nest.rules.map((rule) => <li><strong>{rule.title}</strong>{rule.body !== '' ? ` — ${rule.body}` : ''}</li>)}</ol>
          </details>
        ) : null}
      </section>

      {active && csrfToken !== null ? (
        <form method="post" action="/posts/create" class="m-card m-stack">
          <input type="hidden" name="csrf" value={csrfToken} /><input type="hidden" name="back" value={back} />
          <input type="hidden" name="kind" value="chirp" /><input type="hidden" name="visibility" value="nest" /><input type="hidden" name="nest" value={nest.id} />
          <div class="m-field"><label for="body">Post to {nest.name}</label><textarea id="body" name="body" rows="3" maxlength="2000"></textarea></div>
          <button class="m-button" type="submit">Post</button>
        </form>
      ) : null}

      {posts.length === 0 ? <p class="m-card m-muted">No posts yet.</p> : null}
      {posts.map((post) => <PostCard post={post} csrf={csrfToken} back={back} full={false} />)}
      {next !== null ? <a class="m-button" href={`${back}?cursor=${encodeURIComponent(next)}`}>Older posts</a> : null}
    </main>
  )
}