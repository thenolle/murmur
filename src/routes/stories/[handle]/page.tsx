/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { reactionKeys } from '../../../messages/service.ts'
import type { loader } from './page.server.ts'

const glyph: Record<string, string> = { heart: '❤️', laugh: '😂', like: '👍', wow: '😮', sad: '😢', thanks: '🙏' }

export default function StoryPage(props: PageProps<ParamsOf<'/stories/[handle]'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const story = d.stories[d.index]
  const base = `/stories/${d.author.handle}`
  if (story === undefined) return <main class="m-shell"><p class="m-card m-muted">No active stories from @{d.author.handle}. <a href="/">Back</a></p></main>
  const left = Math.max(0, Math.round((story.expiresAt - Date.now()) / 3_600_000))
  return (
    <main class="m-shell m-stack">
      <p><a href="/">Close</a> · <a href={`/u/${d.author.handle}`}>{d.author.name} @{d.author.handle}</a> · {d.index + 1}/{d.stories.length} · {left}h left</p>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      {d.sent ? <p class="m-card" role="status">Reply sent.</p> : null}
      <article class={`m-story ${story.media === null ? `m-bg-${story.background ?? 'paper'}` : ''}`}>
        {story.media?.kind === 'image' ? <img src={`/media/${story.media.id}/full`} alt={story.media.alt} /> : null}
        {story.media?.kind === 'video' ? <video controls autoplay muted loop src={`/media/${story.media.id}/full`} poster={`/media/${story.media.id}/poster`} aria-label={story.media.alt}></video> : null}
        {story.text !== null ? <p class="m-story-text">{story.text}</p> : null}
      </article>
      <nav class="m-choice" aria-label="Story navigation">
        {d.index > 0 ? <a class="m-button" href={`${base}?i=${d.index - 1}`}>Previous</a> : null}
        {d.index < d.stories.length - 1 ? <a class="m-button" href={`${base}?i=${d.index + 1}`}>Next</a> : null}
      </nav>

      {d.csrfToken !== null && !story.mine ? (
        <section class="m-card m-stack">
          <div class="m-post-actions">
            {reactionKeys.map((key) => (
              <form method="post" action="/stories/react">
                <input type="hidden" name="csrf" value={d.csrfToken ?? ''} /><input type="hidden" name="id" value={story.id} />
                <input type="hidden" name="reaction" value={key} /><input type="hidden" name="back" value={`${base}?i=${d.index}`} />
                <button class="m-button" type="submit" aria-pressed={story.reaction === key ? 'true' : 'false'}>{glyph[key] ?? key}</button>
              </form>
            ))}
          </div>
          <form method="post" action="/stories/reply" class="m-stack">
            <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="id" value={story.id} />
            <input type="hidden" name="back" value={`${base}?i=${d.index}`} />
            <div class="m-field"><label for="body">Reply privately</label><input id="body" name="body" maxlength="2000" required /></div>
            <button class="m-button" type="submit">Send</button>
          </form>
        </section>
      ) : null}

      {story.mine && d.csrfToken !== null ? (
        <section class="m-card m-stack">
          <h2>{story.viewers ?? 0} views</h2>
          <ul class="m-stack">
            {d.viewers.map((viewer) => <li><a href={`/u/${viewer.handle}`}>{viewer.name} @{viewer.handle}</a> {viewer.reaction !== null ? (glyph[viewer.reaction] ?? '') : ''}</li>)}
          </ul>
          <form method="post" action="/stories/delete">
            <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="id" value={story.id} />
            <button class="m-button" type="submit">Delete this story</button>
          </form>
        </section>
      ) : null}
    </main>
  )
}