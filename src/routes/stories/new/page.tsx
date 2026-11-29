/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { storyBackgrounds } from '../../../stories/query.ts'
import type { loader } from './page.server.ts'

export default function NewStoryPage(props: PageProps<ParamsOf<'/stories/new'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell">
      <form method="post" action="/stories/create" class="m-card m-stack">
        <h1>New story</h1>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
        <input type="hidden" name="csrf" value={d.csrfToken} />
        <div class="m-field"><label for="text">Text (optional with a photo or video)</label><textarea id="text" name="text" rows="4" maxlength="280"></textarea></div>
        <div class="m-field">
          <label for="background">Background for text</label>
          <select id="background" name="background">{storyBackgrounds.map((name) => <option value={name}>{name}</option>)}</select>
        </div>
        <div class="m-field">
          <label for="audience">Who can see it</label>
          <select id="audience" name="audience">
            <option value="flock">My flock</option><option value="close">Close flock only</option><option value="public">Everyone</option>
          </select>
        </div>
        <details>
          <summary>Use an upload ({d.uploads.length}) · <a href="/media">Manage uploads</a></summary>
          {d.uploads.map((item) => <label class="m-choice"><input type="radio" name="media" value={item.id} /> {item.kind}: {item.alt || item.id}</label>)}
        </details>
        <button class="m-button" type="submit">Share for 24 hours</button>
      </form>
    </main>
  )
}