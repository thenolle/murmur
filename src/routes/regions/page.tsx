/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../regions/query.ts'
import type { loader } from './page.server.ts'

export default function RegionsPage(props: PageProps<ParamsOf<'/regions'>, LoaderData<typeof loader>>): Child {
  return (
    <main class="m-shell m-stack">
      <h1>Regions</h1>
      {props.data.regions.map((region) => (
        <article class="m-card">
          <a href={`/regions/${region.slug}`}><strong>{regionName(region.slug)}</strong></a>
          <p class="m-muted">{region.biome} · {region.species} species · {region.birds} birds · {region.nests} nests</p>
        </article>
      ))}
    </main>
  )
}