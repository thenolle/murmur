/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function WritePage(props: PageProps<ParamsOf<'/write'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell">
      <form method="post" action="/posts/article" class="m-card m-stack">
        <h1>Write an article</h1>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
        <input type="hidden" name="csrf" value={d.csrfToken} />
        <div class="m-field"><label for="title">Title</label><input id="title" name="title" maxlength="200" required /></div>
        <div class="m-field"><label for="body">Body (blank line between paragraphs)</label><textarea id="body" name="body" rows="14" maxlength="20000" required></textarea></div>
        <div class="m-field">
          <label for="visibility">Who can read it</label>
          <select id="visibility" name="visibility">
            <option value="public">Everyone</option>
            <option value="flock">My flock</option>
          </select>
        </div>
        <button class="m-button" type="submit">Publish</button>
        <a href="/">Cancel</a>
      </form>
    </main>
  )
}