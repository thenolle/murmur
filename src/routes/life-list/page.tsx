/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function LifeListPage(props: PageProps<ParamsOf<'/life-list'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Life list</h1>
      <section class="m-card m-stack">
        <p><strong>{d.seen}</strong> of {d.total} species seen</p>
        <progress max={Math.max(d.total, 1)} value={d.seen}>{d.seen}/{d.total}</progress>
        <p class="m-muted">Birds you follow and places you migrate to fill this book. <a href="/journey">Your journey</a> · <a href="/species">All species</a></p>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      </section>
      {d.entries.length === 0 ? <p class="m-card m-muted">Nothing here yet. Follow a few birds or wait for the next migration.</p> : null}
      {d.entries.map((entry) => (
        <article class="m-card m-stack">
          <a href={`/species/${entry.speciesId}`}><strong>{entry.name}</strong></a>
          <span class="m-muted">{entry.source} · {new Date(entry.firstSeenAt).toISOString().slice(0, 10)}</span>
          <form method="post" action="/life-list/note" class="m-choice">
            <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="species" value={entry.speciesId} />
            <label class="m-muted" for={`n-${entry.speciesId}`}>Note</label>
            <input id={`n-${entry.speciesId}`} name="note" value={entry.note} maxlength="200" />
            <button class="m-button" type="submit">Save</button>
          </form>
        </article>
      ))}
    </main>
  )
}