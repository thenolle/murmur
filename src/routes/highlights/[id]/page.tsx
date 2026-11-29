/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function HighlightPage(props: PageProps<ParamsOf<'/highlights/[id]'>, LoaderData<typeof loader>>): Child {
  const { highlight } = props.data
  return (
    <main class="m-shell m-stack">
      <h1>{highlight.title}</h1>
      <p class="m-muted">by <a href={`/u/${highlight.handle}`}>{highlight.name}</a></p>
      {highlight.stories.length === 0 ? <p class="m-card m-muted">No stories you can see in this highlight.</p> : null}
      {highlight.stories.map((story) => (
        <article class={`m-story ${story.media === null ? `m-bg-${story.background ?? 'paper'}` : ''}`}>
          {story.media?.kind === 'image' ? <img src={`/media/${story.media.id}/full`} alt={story.media.alt} loading="lazy" /> : null}
          {story.media?.kind === 'video' ? <video controls preload="metadata" src={`/media/${story.media.id}/full`} poster={`/media/${story.media.id}/poster`} aria-label={story.media.alt}></video> : null}
          {story.text !== null ? <p class="m-story-text">{story.text}</p> : null}
        </article>
      ))}
    </main>
  )
}