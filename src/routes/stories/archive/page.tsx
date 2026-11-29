/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function ArchivePage(props: PageProps<ParamsOf<'/stories/archive'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Story archive</h1>
      <p><a href="/stories/new">New story</a> · <a href="/">Home</a></p>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      <section class="m-card m-stack">
        <h2>Highlights</h2>
        {d.highlights.length === 0 ? <p class="m-muted">No highlights yet. Tick stories below to make one.</p> : null}
        <ul class="m-stack">
          {d.highlights.map((item) => (
            <li class="m-choice">
              <a href={`/highlights/${item.id}`}>{item.title}</a> <span class="m-muted">({item.count})</span>
              <form method="post" action="/highlights/delete">
                <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="id" value={item.id} />
                <button class="m-button" type="submit">Delete</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <form method="post" action="/stories/highlight" class="m-card m-stack">
        <h2>Your latest stories</h2>
        <input type="hidden" name="csrf" value={d.csrfToken} />
        {d.stories.length === 0 ? <p class="m-muted">Nothing here yet.</p> : null}
        {d.stories.map((story, index) => (
          <label class="m-choice">
            <input type="checkbox" name={`s${index}`} value={story.id} />
            {story.text ?? story.media?.kind ?? 'story'} · {new Date(story.createdAt).toISOString().slice(0, 10)} · {story.expiresAt > Date.now() ? 'live' : 'archived'}
          </label>
        ))}
        <div class="m-field"><label for="title">Highlight name</label><input id="title" name="title" maxlength="40" /></div>
        <button class="m-button" type="submit">Create highlight</button>
      </form>
    </main>
  )
}