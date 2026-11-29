/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function TagPage(props: PageProps<ParamsOf<'/tag/[tag]'>, LoaderData<typeof loader>>): Child {
  const { tag, csrfToken, posts, next } = props.data
  const back = `/tag/${encodeURIComponent(tag)}`
  return (
    <main class="m-shell m-stack">
      <h1>#{tag}</h1>
      {posts.length === 0 ? <p class="m-card m-muted">No posts with this tag yet.</p> : null}
      {posts.map((post) => <PostCard post={post} csrf={csrfToken} back={back} full={false} />)}
      {next !== null ? <a class="m-button" href={`${back}?cursor=${encodeURIComponent(next)}`}>Older posts</a> : null}
    </main>
  )
}