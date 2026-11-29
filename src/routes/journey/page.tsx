/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../regions/query.ts'
import type { loader } from './page.server.ts'

const labels: Record<string, string> = { spring_migration: 'Spring migration', breeding: 'Breeding season', autumn_migration: 'Autumn migration', winter: 'Winter' }
const day = (at: number): string => new Date(at).toISOString().slice(0, 10)

export default function JourneyPage(props: PageProps<ParamsOf<'/journey'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const trip = d.journey
  const progress = trip === null ? 0 : Math.min(1, Math.max(0, (d.now - trip.departsAt) / (trip.arrivesAt - trip.departsAt)))
  return (
    <main class="m-shell m-stack">
      <h1>Journey</h1>
      <section class="m-card m-stack">
        <h2>{labels[d.season.kind] ?? d.season.kind}</h2>
        <p class="m-muted">{day(d.season.startsAt)} to {day(d.season.endsAt)}</p>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
        {trip === null ? <p>No migration this season for your species. Birds of other species may be on the move.</p> : (
          <div class="m-stack">
            <p>{regionName(trip.from)} → {regionName(trip.to)} · <strong>{trip.status}</strong></p>
            <p class="m-muted">Departs {day(trip.departsAt)} · arrives {day(trip.arrivesAt)}</p>
            {trip.status === 'flying' ? <progress max="1" value={progress}>{Math.round(progress * 100)}%</progress> : null}
            {trip.status === 'scheduled' ? (
              <form method="post" action="/journey/skip">
                <input type="hidden" name="csrf" value={d.csrfToken} />
                <button class="m-button" type="submit">Stay home this season</button>
              </form>
            ) : null}
          </div>
        )}
      </section>
      {d.past.length > 0 ? (
        <section class="m-card m-stack">
          <h2>Past journeys</h2>
          <ul class="m-stack">{d.past.map((row) => <li>{row.season}: {regionName(row.from)} → {regionName(row.to)} <span class="m-muted">· {day(row.arrivedAt)}</span></li>)}</ul>
        </section>
      ) : null}
      <p><a href="/life-list">Your life list</a></p>
    </main>
  )
}