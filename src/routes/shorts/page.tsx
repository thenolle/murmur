/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { Act } from '../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function ShortsPage(props: PageProps<ParamsOf<'/shorts'>, LoaderData<typeof loader>>): Child {
  const { csrfToken, posts, next } = props.data
  if (posts.length === 0) return <main class="m-shell"><p class="m-card m-muted">No shorts yet. Upload a video and post it from the home page.</p></main>
  return (
    <section class="m-shorts" aria-label="Shorts">
      {posts.map((post) => {
        const video = post.media.find((item) => item.kind === 'video')
        return (
          <article class="m-short">
            {video ? <video controls loop preload="metadata" poster={`/media/${video.id}/poster`} src={`/media/${video.id}/full`} aria-label={video.alt}></video> : null}
            <div class="m-short-meta">
              <a href={`/u/${post.author.handle}`}><strong>{post.author.name}</strong> @{post.author.handle}</a>
              {post.body !== '' ? <p class="m-body">{post.body}</p> : null}
              <div class="m-post-actions">
                <a href={`/p/${post.id}`}>Replies {post.counts.replies}</a>
                {csrfToken !== null && post.me !== null ? (
                  <>
                    {post.me.perched
                      ? <Act path="/posts/unperch" id={post.id} csrf={csrfToken} back="/shorts" label={`Perched ${post.counts.perches}`} />
                      : <Act path="/posts/perch" id={post.id} csrf={csrfToken} back="/shorts" label={`Perch ${post.counts.perches}`} />}
                    {post.me.bookmarked
                      ? <Act path="/posts/unbookmark" id={post.id} csrf={csrfToken} back="/shorts" label="Saved" />
                      : <Act path="/posts/bookmark" id={post.id} csrf={csrfToken} back="/shorts" label="Save" />}
                  </>
                ) : null}
              </div>
            </div>
          </article>
        )
      })}
      {next !== null ? <a class="m-button" href={`/shorts?cursor=${encodeURIComponent(next)}`}>More shorts</a> : null}
    </section>
  )
}