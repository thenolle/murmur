/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../../regions/query.ts'
import type { loader } from './page.server.ts'

export default function RegionPageView(props: PageProps<ParamsOf<'/regions/[slug]'>, LoaderData<typeof loader>>): Child {
  const { region, csrfToken, error } = props.data
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>{regionName(region.slug)}</h1>
        <p class="m-muted">{region.biome} · {region.species} species · {region.birds} birds</p>
        {error !== null ? <p class="m-error" role="alert">{error}</p> : null}
        {csrfToken !== null ? (
          <div class="m-choice">
            {region.joined && region.chatId !== null ? <a class="m-button" href={`/messages/${region.chatId}`}>Open chat</a> : null}
            <form method="post" action={region.joined ? '/regions/chat/leave' : '/regions/chat/join'}>
              <input type="hidden" name="csrf" value={csrfToken} /><input type="hidden" name="slug" value={region.slug} />
              <button class="m-button" type="submit">{region.joined ? 'Leave chat' : 'Join regional chat'}</button>
            </form>
          </div>
        ) : null}
      </section>

      <section class="m-card m-stack">
        <h2>Nests ({region.nestList.length})</h2>
        {region.nestList.length === 0 ? <p class="m-muted">None yet. <a href="/nests">Start one</a>.</p> : null}
        <ul class="m-stack">{region.nestList.map((nest) => <li><a href={`/n/${nest.slug}`}>{nest.name}</a> <span class="m-muted">· {nest.members} birds</span></li>)}</ul>
      </section>

      <section class="m-card m-stack">
        <h2>Birds found here</h2>
        <ul class="m-chips">{region.speciesList.map((species) => <li class="m-muted">{species.name}</li>)}</ul>
      </section>
    </main>
  )
}