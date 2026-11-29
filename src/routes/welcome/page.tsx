/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'
import { Avatar } from '../../components/Avatar.tsx'

export default function WelcomePage(props: PageProps<ParamsOf<'/welcome'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const selected = d.selected
  const bird = d.bird
  return (
    <main class="m-shell">
      <section class="m-card m-stack">
        <h1>Hatch your bird</h1>
        <p class="m-muted">Choose a species. Your individual bird is picked for you, always the same one for you.</p>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}

        <form method="get" action="/welcome" class="m-field">
          <label for="species">Species</label>
          <select id="species" name="species">
            {d.species.map((entry) => (
              <option value={entry.id} selected={selected?.id === entry.id}>{entry.name}</option>
            ))}
          </select>
          <button class="m-button" type="submit">Preview</button>
        </form>

        {selected !== null && bird !== null ? (
          <div class="m-stack">
            <h2>{selected.name}</h2>
            {d.avatar !== null ? <Avatar view={d.avatar} size={200} /> : null}
            <p class="m-muted">{selected.scientificName} · {selected.family}</p>
            <p>Diet: {selected.diet}. Migration: {selected.migration}. Habitats: {selected.habitats.join(', ')}.</p>
            <p class="m-muted">Found in: {selected.regions.join(', ')}</p>
            <p>
              Your bird, number {bird.index}: {bird.temperament}, with a {bird.call} call, {bird.markings} plumage,
              {bird.eye} eyes{bird.tuft ? ' and a small tuft' : ''}. Quirk: {bird.quirk}.
            </p>

            <form method="post" action="/welcome/hatch" class="m-stack">
              <input type="hidden" name="csrf" value={d.csrfToken} />
              <input type="hidden" name="species" value={selected.id} />
              <fieldset>
                <legend>Pick a name</legend>
                {d.proposals.map((name, position) => (
                  <label class="m-choice">
                    <input type="radio" name="pick" value={name} checked={position === 0} /> {name}
                  </label>
                ))}
                <a href={`/welcome?species=${encodeURIComponent(selected.id)}&round=${d.round + 1}`}>Roll again</a>
              </fieldset>
              <div class="m-field">
                <label for="custom">Or choose your own name</label>
                <input id="custom" name="custom" maxlength="40" autocomplete="off" />
              </div>
              <div class="m-field">
                <label for="handle">Handle</label>
                <input id="handle" name="handle" value={d.handleSuggestion} required minlength="3" maxlength="24" pattern="[a-z0-9_]{3,24}" autocomplete="off" />
              </div>
              <button class="m-button" type="submit">Hatch</button>
            </form>
          </div>
        ) : null}
      </section>
    </main>
  )
}