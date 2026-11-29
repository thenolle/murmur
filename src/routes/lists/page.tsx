/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function ListsPage(props: PageProps<ParamsOf<'/lists'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Lists</h1>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      {d.lists.length === 0 ? <p class="m-card m-muted">Lists are timelines of birds you pick, even ones you do not follow.</p> : null}
      <ul class="m-stack">
        {d.lists.map((list) => <li class="m-card"><a href={`/lists/${list.id}`}>{list.name}</a> <span class="m-muted">· {list.members} birds · {list.visibility}</span></li>)}
      </ul>
      <form method="post" action="/lists/create" class="m-card m-stack">
        <h2>New list</h2>
        <input type="hidden" name="csrf" value={d.csrfToken} />
        <div class="m-field"><label for="name">Name</label><input id="name" name="name" maxlength="60" required /></div>
        <div class="m-field"><label for="description">Description</label><textarea id="description" name="description" rows="2" maxlength="300"></textarea></div>
        <div class="m-field">
          <label for="visibility">Who can see it</label>
          <select id="visibility" name="visibility"><option value="private">Only me</option><option value="public">Anyone with the link</option></select>
        </div>
        <button class="m-button" type="submit">Create list</button>
      </form>
    </main>
  )
}