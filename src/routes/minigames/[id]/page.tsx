/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function MinigamePage(props: PageProps<ParamsOf<'/minigames/[id]'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <p><a href="/minigames">All games</a></p>
      <h1>{d.title}</h1>
      <p class="m-muted">{d.blurb}</p>
      <section id="game" data-game={d.id} class="m-card m-stack">
        <p id="game-status" role="status" aria-live="polite">{d.signedIn ? 'Press start when you are ready.' : 'Sign in to play.'}</p>
        {d.id === 'nest-memory'
          ? <div id="game-board" class="m-pads">{[0, 1, 2, 3].map((index) => <button type="button" class="m-pad" data-pad={String(index)} aria-label={`Pad ${index + 1}`} disabled></button>)}</div>
          : <div id="game-board"><button type="button" class="m-peck" data-peck disabled>Wait…</button></div>}
        {d.signedIn ? <button id="game-start" class="m-button" type="button">Start</button> : <a class="m-button" href={`/auth/google/login?return_to=%2Fminigames%2F${d.id}`}>Sign in</a>}
        <noscript><p>This game needs JavaScript.</p></noscript>
      </section>
      {d.boards.map((section) => (
        <section class="m-card m-stack">
          <h2>{section.label}</h2>
          {section.rows.length === 0 ? <p class="m-muted">No scores yet.</p> : null}
          <ol class="m-stack">{section.rows.map((row) => <li><a href={`/u/${row.handle}`}>{row.name}</a> <span class="m-muted">· {row.score}</span></li>)}</ol>
        </section>
      ))}
      <script src="/assets/minigames.js" defer></script>
    </main>
  )
}