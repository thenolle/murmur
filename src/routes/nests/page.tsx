/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../regions/query.ts'
import type { loader } from './page.server.ts'

export default function NestsPage(props: PageProps<ParamsOf<'/nests'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Nests</h1>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      <p>
        <a href="/nests" aria-current={d.region === null ? 'page' : undefined}>All</a>
        {d.regions.map((slug) => <> · <a href={`/nests?region=${slug}`} aria-current={d.region === slug ? 'page' : undefined}>{regionName(slug)}</a></>)}
      </p>

      {d.mine.length > 0 ? (
        <section class="m-card m-stack">
          <h2>My nests</h2>
          <ul class="m-stack">{d.mine.map((nest) => <li><a href={`/n/${nest.slug}`}>{nest.name}</a> <span class="m-muted">· {nest.status === 'pending' ? 'waiting for approval' : nest.role}</span></li>)}</ul>
        </section>
      ) : null}

      {d.nests.length === 0 ? <p class="m-card m-muted">No nests here yet. Start one below.</p> : null}
      {d.nests.map((nest) => (
        <article class="m-card">
          <a href={`/n/${nest.slug}`}><strong>{nest.name}</strong></a>{d.csrfToken !== null && !d.mine.some((mine) => mine.slug === nest.slug) ? <> · <a href={`/report?type=nest&id=${nest.slug}`}>Report</a></> : null} <span class="m-muted">· {nest.members} birds · {nest.visibility}{nest.region !== null ? ` · ${regionName(nest.region)}` : ''}</span>
          {nest.description !== '' ? <p>{nest.description.slice(0, 160)}</p> : null}
        </article>
      ))}

      {d.csrfToken !== null ? (
        <form method="post" action="/nests/create" class="m-card m-stack">
          <h2>Start a nest</h2>
          <input type="hidden" name="csrf" value={d.csrfToken} />
          <div class="m-field"><label for="name">Name</label><input id="name" name="name" maxlength="60" required /></div>
          <div class="m-field"><label for="slug">Address (letters, numbers, dashes)</label><input id="slug" name="slug" maxlength="30" required /></div>
          <div class="m-field"><label for="description">Description</label><textarea id="description" name="description" rows="3" maxlength="1000"></textarea></div>
          <div class="m-field">
            <label for="visibility">Who can join</label>
            <select id="visibility" name="visibility">
              <option value="public">Public: anyone joins</option>
              <option value="restricted">Restricted: readable by all, joining needs approval</option>
              <option value="private">Private: invite only and hidden</option>
            </select>
          </div>
          <div class="m-field">
            <label for="region">Region (optional)</label>
            <select id="region" name="region"><option value="">None</option>{d.regions.map((slug) => <option value={slug}>{regionName(slug)}</option>)}</select>
          </div>
          <button class="m-button" type="submit">Create nest</button>
        </form>
      ) : null}
    </main>
  )
}