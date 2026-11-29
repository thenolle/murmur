/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function ListPageView(props: PageProps<ParamsOf<'/lists/[id]'>, LoaderData<typeof loader>>): Child {
  const { list, csrfToken, error, posts, next } = props.data
  const back = `/lists/${list.id}`
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>{list.name}</h1>
        <p class="m-muted">by <a href={`/u/${list.owner.handle}`}>@{list.owner.handle}</a> · {list.members.length} birds · {list.visibility}</p>
        {list.description !== '' ? <p>{list.description}</p> : null}
        {error !== null ? <p class="m-error" role="alert">{error}</p> : null}
        <ul class="m-chips">
          {list.members.map((member) => (
            <li class="m-choice">
              <a href={`/u/${member.handle}`}>@{member.handle}</a>
              {list.isOwner && csrfToken !== null ? (
                <form method="post" action="/lists/remove">
                  <input type="hidden" name="csrf" value={csrfToken} />
                  <input type="hidden" name="id" value={list.id} />
                  <input type="hidden" name="handle" value={member.handle} />
                  <button class="m-button" type="submit">Remove</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {list.isOwner && csrfToken !== null ? (
        <section class="m-card m-stack">
          <form method="post" action="/lists/add" class="m-stack">
            <input type="hidden" name="csrf" value={csrfToken} />
            <input type="hidden" name="id" value={list.id} />
            <div class="m-field"><label for="handle">Add a bird by handle</label><input id="handle" name="handle" maxlength="24" required /></div>
            <button class="m-button" type="submit">Add</button>
          </form>
          <details>
            <summary>Edit or delete this list</summary>
            <form method="post" action="/lists/update" class="m-stack">
              <input type="hidden" name="csrf" value={csrfToken} />
              <input type="hidden" name="id" value={list.id} />
              <div class="m-field"><label for="name">Name</label><input id="name" name="name" value={list.name} maxlength="60" required /></div>
              <div class="m-field"><label for="description">Description</label><textarea id="description" name="description" rows="2" maxlength="300">{list.description}</textarea></div>
              <div class="m-field">
                <label for="visibility">Who can see it</label>
                <select id="visibility" name="visibility">
                  <option value="private" selected={list.visibility === 'private'}>Only me</option>
                  <option value="public" selected={list.visibility === 'public'}>Anyone with the link</option>
                </select>
              </div>
              <button class="m-button" type="submit">Save</button>
            </form>
            <form method="post" action="/lists/delete">
              <input type="hidden" name="csrf" value={csrfToken} />
              <input type="hidden" name="id" value={list.id} />
              <button class="m-button" type="submit">Delete list</button>
            </form>
          </details>
        </section>
      ) : null}

      {posts.length === 0 ? <p class="m-card m-muted">No posts from this list yet.</p> : null}
      {posts.map((post) => <PostCard post={post} csrf={csrfToken} back={back} full={false} />)}
      {next !== null ? <a class="m-button" href={`${back}?cursor=${encodeURIComponent(next)}`}>Older posts</a> : null}
    </main>
  )
}