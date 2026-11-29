/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { ProposalCard } from '../../../components/ProposalCard.tsx'
import { regionName } from '../../../regions/query.ts'
import { locales } from '../../../shared/locales.ts'
import type { loader } from './page.server.ts'

export default function SpeciesDetailPage(props: PageProps<ParamsOf<'/species/[id]'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const { species } = d
  const back = `/species/${species.id}`
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />
  return (
    <main class="m-shell m-stack">
      <p><a href="/species">All species</a></p>
      <section class="m-card m-stack">
        <h1>{species.name}</h1>
        <p class="m-muted"><em>{species.scientificName}</em> · {species.family}{species.mine ? ' · your species' : ''}</p>
        {species.description !== '' ? <p class="m-body">{species.description}</p> : null}
        <p>Diet: {species.diet} · Movement: {species.migration} · Habitats: {species.habitats.join(', ') || 'unknown'}</p>
        <p class="m-muted">{species.birds} birds of this species on Murmur · {species.rosterSize} individuals</p>
        <ul class="m-chips">{species.regions.map((region) => <li><a class="m-button" href={`/regions/${region.id}`}>{regionName(region.id)} · {region.presence}</a></li>)}</ul>
        <p class="m-muted">Names: {species.translations.map((item) => `${item.locale}: ${item.name}`).join(' · ')}</p>
      </section>

      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      <h2>Suggestions ({d.open.length})</h2>
      {d.open.map((proposal) => <ProposalCard proposal={proposal} csrf={d.csrfToken} back={back} staff={d.staff} />)}
      {d.decided.map((proposal) => <ProposalCard proposal={proposal} csrf={null} back={back} staff={false} />)}

      {d.csrfToken !== null ? (
        <section class="m-card m-stack">
          <h2>Suggest a change</h2>
          <details>
            <summary>Correct a fact</summary>
            <form method="post" action="/species/propose" class="m-stack">
              {hidden('csrf', d.csrfToken)}{hidden('species', species.id)}{hidden('kind', 'correction')}
              <div class="m-field">
                <label for="field">What</label>
                <select id="field" name="field"><option value="diet">Diet</option><option value="migration">Migration</option><option value="habitats">Habitats (comma separated)</option><option value="family">Family</option></select>
              </div>
              <div class="m-field"><label for="value">New value</label><input id="value" name="value" maxlength="120" required /></div>
              <button class="m-button" type="submit">Suggest</button>
            </form>
          </details>
          <details>
            <summary>Add a bird name</summary>
            <form method="post" action="/species/propose" class="m-stack">
              {hidden('csrf', d.csrfToken)}{hidden('species', species.id)}{hidden('kind', 'name')}
              <div class="m-field"><label for="name">Name for birds of this species</label><input id="name" name="name" maxlength="40" required /></div>
              <button class="m-button" type="submit">Suggest</button>
            </form>
          </details>
          <details>
            <summary>Translate</summary>
            <form method="post" action="/species/propose" class="m-stack">
              {hidden('csrf', d.csrfToken)}{hidden('species', species.id)}{hidden('kind', 'translation')}
              <div class="m-field"><label for="locale">Language</label><select id="locale" name="locale">{locales.map((locale) => <option value={locale}>{locale}</option>)}</select></div>
              <div class="m-field"><label for="commonName">Common name</label><input id="commonName" name="commonName" maxlength="80" required /></div>
              <div class="m-field"><label for="description">Description</label><textarea id="description" name="description" rows="3" maxlength="1000"></textarea></div>
              <button class="m-button" type="submit">Suggest</button>
            </form>
          </details>
        </section>
      ) : null}
    </main>
  )
}