/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function BookmarksPage(props: PageProps<ParamsOf<'/bookmarks'>, LoaderData<typeof loader>>): Child {
  const { csrfToken, posts, next } = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Saved posts</h1>
      {posts.length === 0 ? <p class="m-card m-muted">Nothing saved yet. Use Save on any post.</p> : null}
      {posts.map((post) => <PostCard post={post} csrf={csrfToken} back="/bookmarks" full={false} />)}
      {next !== null ? <a class="m-button" href={`/bookmarks?cursor=${encodeURIComponent(next)}`}>Older</a> : null}
    </main>
  )
}