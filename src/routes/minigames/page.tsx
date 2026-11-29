/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function MinigamesPage(props: PageProps<ParamsOf<'/minigames'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Games</h1>
      {d.signedIn ? <p class="m-muted">Feathers earned from games today: {d.earned} of {d.cap}</p> : <p class="m-muted"><a href="/auth/google/login?return_to=%2Fminigames">Sign in</a> to play and earn feathers.</p>}
      {d.games.map((game) => (
        <article class="m-card m-stack">
          <a href={`/minigames/${game.id}`}><strong>{game.title}</strong></a>
          <span class="m-muted">{game.blurb}{game.best !== null ? ` · your best: ${game.best}` : ''}</span>
        </article>
      ))}
    </main>
  )
}