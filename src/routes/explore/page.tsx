/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function ExplorePage(props: PageProps<ParamsOf<'/explore'>, LoaderData<typeof loader>>): Child {
  const { csrfToken, tags, people, hot } = props.data
  return (
    <main class="m-shell m-stack">
      <p><a href="/nests">Browse nests</a> · <a href="/regions">Regions</a> · <a href="/species">Species</a></p>
      <form method="get" action="/search" role="search" class="m-card m-stack">
        <div class="m-field"><label for="q">Search posts, birds and #tags</label><input id="q" name="q" type="search" maxlength="100" required /></div>
        <button class="m-button" type="submit">Search</button>
      </form>

      <section class="m-card m-stack">
        <h2>Trending today</h2>
        {tags.length === 0 ? <p class="m-muted">Nothing is trending yet. Use a #hashtag to start something.</p> : null}
        <ul class="m-chips">
          {tags.map((tag) => <li><a class="m-button" href={`/tag/${encodeURIComponent(tag.tag)}`}>#{tag.tag} · {tag.birds}</a></li>)}
        </ul>
      </section>

      {people.length > 0 && csrfToken !== null ? (
        <section class="m-card m-stack">
          <h2>Birds to join</h2>
          <ul class="m-stack">
            {people.map((person) => (
              <li class="m-choice">
                <a href={`/u/${person.handle}`}>{person.name} @{person.handle}</a>
                <form method="post" action="/social/follow">
                  <input type="hidden" name="csrf" value={csrfToken} />
                  <input type="hidden" name="handle" value={person.handle} />
                  <input type="hidden" name="back" value="/explore" />
                  <button class="m-button" type="submit">Join flock</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <h2>Hot right now</h2>
      {hot.length === 0 ? <p class="m-card m-muted">No hot posts yet.</p> : null}
      {hot.map((post) => <PostCard post={post} csrf={csrfToken} back="/explore" full={false} />)}
    </main>
  )
}