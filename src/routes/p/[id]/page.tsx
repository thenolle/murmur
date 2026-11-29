/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function PostPage(props: PageProps<ParamsOf<'/p/[id]'>, LoaderData<typeof loader>>): Child {
  const { post, replies, csrfToken, error } = props.data
  const back = `/p/${post.id}`
  return (
    <main class="m-shell m-stack">
      <p><a href="/">Back to feed</a></p>
      {error !== null ? <p class="m-error" role="alert">{error}</p> : null}
      <PostCard post={post} csrf={csrfToken} back={back} full={true} />

      {csrfToken !== null && post.kind !== 'article' ? (
        <section class="m-card m-stack">
          <form method="post" action="/posts/create" class="m-stack">
            <input type="hidden" name="csrf" value={csrfToken} />
            <input type="hidden" name="kind" value="chirp" />
            <input type="hidden" name="parent" value={post.id} />
            <input type="hidden" name="visibility" value="public" />
            <input type="hidden" name="back" value={back} />
            <div class="m-field"><label for="reply">Reply</label><textarea id="reply" name="body" rows="3" maxlength="300" required></textarea></div>
            <button class="m-button" type="submit">Reply</button>
          </form>
          {post.visibility === 'public' ? (
            <details>
              <summary>Quote this post</summary>
              <form method="post" action="/posts/create" class="m-stack">
                <input type="hidden" name="csrf" value={csrfToken} />
                <input type="hidden" name="kind" value="chirp" />
                <input type="hidden" name="quote" value={post.id} />
                <input type="hidden" name="visibility" value="public" />
                <div class="m-field"><label for="quote">Your comment</label><textarea id="quote" name="body" rows="3" maxlength="300" required></textarea></div>
                <button class="m-button" type="submit">Quote</button>
              </form>
            </details>
          ) : null}
        </section>
      ) : null}

      {post.me?.canEdit === true ? (
        <section class="m-card">
          <form method="post" action="/posts/edit" class="m-stack">
            <input type="hidden" name="csrf" value={csrfToken ?? ''} />
            <input type="hidden" name="id" value={post.id} />
            <div class="m-field"><label for="edit">Edit (within 30 minutes)</label><textarea id="edit" name="body" rows="4">{post.body}</textarea></div>
            <button class="m-button" type="submit">Save edit</button>
          </form>
        </section>
      ) : null}

      {post.me?.mine === true ? (
        <form method="post" action="/posts/delete">
          <input type="hidden" name="csrf" value={csrfToken ?? ''} />
          <input type="hidden" name="id" value={post.id} />
          <button class="m-button" type="submit">Delete this post</button>
        </form>
      ) : null}

      {replies.map((reply) => <PostCard post={reply} csrf={csrfToken} back={back} full={false} />)}
    </main>
  )
}