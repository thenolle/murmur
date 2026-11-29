/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { Avatar } from '../../../components/Avatar.tsx'
import { PostCard } from '../../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

function Action(props: { path: string; handle: string; csrf: string; label: string }): Child {
  return (
    <form method="post" action={props.path}>
      <input type="hidden" name="csrf" value={props.csrf} />
      <input type="hidden" name="handle" value={props.handle} />
      <button class="m-button" type="submit">{props.label}</button>
    </form>
  )
}

export default function ProfilePageView(props: PageProps<ParamsOf<'/u/[handle]'>, LoaderData<typeof loader>>): Child {
  const { page, avatar, csrfToken, error, posts, next } = props.data
  const rel = page.relation
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        {avatar !== null ? <Avatar view={avatar} size={160} /> : null}
        <h1>{page.name}</h1>
        <p class="m-muted">@{page.handle} · {page.species}</p>
        {error !== null ? <p class="m-error" role="alert">{error}</p> : null}
        {page.access === 'full' ? (
          page.bio !== null && page.bio !== '' ? <p>{page.bio}</p> : null
        ) : (
          <p class="m-muted">This profile is limited. Follow requests are approved by the owner.</p>
        )}
        {page.counts !== null ? <p>{page.counts.followers} in their flock · following {page.counts.following}</p> : null}

        {page.isMe ? (
          <a class="m-button" href="/settings">Edit profile and privacy</a>
        ) : csrfToken === null ? (
          <a class="m-button" href={`/auth/google/login?return_to=${encodeURIComponent(`/u/${page.handle}`)}`}>Sign in to follow</a>
        ) : rel !== null ? (
          <div class="m-stack">
            {rel.following ? <Action path="/social/unfollow" handle={page.handle} csrf={csrfToken} label="Leave flock" /> : null}
            {rel.pending ? <Action path="/social/unfollow" handle={page.handle} csrf={csrfToken} label="Cancel request" /> : null}
            {!rel.following && !rel.pending && !rel.blocked && page.visibility !== 'private' ? <Action path="/social/follow" handle={page.handle} csrf={csrfToken} label="Join flock" /> : null}
            {rel.blocked ? <Action path="/social/unblock" handle={page.handle} csrf={csrfToken} label="Unblock" /> : <Action path="/social/block" handle={page.handle} csrf={csrfToken} label="Block" />}
            {rel.muted ? <Action path="/social/unmute" handle={page.handle} csrf={csrfToken} label="Unmute" /> : <Action path="/social/mute" handle={page.handle} csrf={csrfToken} label="Mute" />}
          </div>
        ) : null}
        {!page.isMe && csrfToken !== null ? <a href={`/report?type=user&id=${page.handle}`}>Report</a> : null}
      </section>
      {posts.map((post) => <PostCard post={post} csrf={csrfToken} back={`/u/${page.handle}`} full={false} />)}
      {next !== null ? <a class="m-button" href={`/u/${page.handle}?cursor=${encodeURIComponent(next)}`}>Older posts</a> : null}
    </main>
  )
}