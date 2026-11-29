/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../regions/query.ts'
import type { loader } from './page.server.ts'

export default function SpeciesListPage(props: PageProps<ParamsOf<'/species'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const link = (page: number): string => `/species?q=${encodeURIComponent(d.q)}${d.region !== null ? `&region=${d.region}` : ''}&page=${page}`
  return (
    <main class="m-shell m-stack">
      <h1>Species</h1>
      <p><a href="/proposals">Community suggestions</a></p>
      <form method="get" action="/species" role="search" class="m-card m-stack">
        <div class="m-field"><label for="q">Name, scientific name or family</label><input id="q" name="q" value={d.q} maxlength="60" /></div>
        <div class="m-field">
          <label for="region">Region</label>
          <select id="region" name="region"><option value="">Anywhere</option>{d.regions.map((slug) => <option value={slug} selected={d.region === slug}>{regionName(slug)}</option>)}</select>
        </div>
        <button class="m-button" type="submit">Search</button>
      </form>
      {d.items.length === 0 ? <p class="m-card m-muted">No species found.</p> : null}
      <ul class="m-stack">
        {d.items.map((item) => <li class="m-card"><a href={`/species/${item.id}`}><strong>{item.name}</strong></a> <span class="m-muted"><em>{item.scientificName}</em> · {item.family}</span></li>)}
      </ul>
      <p class="m-choice">
        {d.page > 0 ? <a class="m-button" href={link(d.page - 1)}>Previous</a> : null}
        {d.more ? <a class="m-button" href={link(d.page + 1)}>Next</a> : null}
      </p>
    </main>
  )
}