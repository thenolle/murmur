/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { EventCard } from '../../events/query.ts'
import { regionName } from '../../regions/query.ts'
import type { loader } from './page.server.ts'

const stamp = (at: number): string => `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`

function Row(props: { event: EventCard }): Child {
  const { event } = props
  return (
    <article class="m-card m-stack">
      <a href={`/events/${event.id}`}><strong>{event.title}</strong></a>
      <span class="m-muted">{stamp(event.startsAt)} · {event.phase}{event.regionId !== null ? ` · ${regionName(event.regionId)}` : ''}{event.nestSlug !== null ? ` · n/${event.nestSlug}` : ''}</span>
      <span class="m-muted">{event.going} going{event.capacity !== null ? ` of ${event.capacity}` : ''} · {event.interested} interested{event.mine !== null ? ` · you: ${event.mine}` : ''}</span>
    </article>
  )
}

export default function EventsPage(props: PageProps<ParamsOf<'/events'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Events</h1>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      <form method="get" action="/events" class="m-choice">
        <label for="region">Region</label>
        <select id="region" name="region"><option value="">Anywhere</option>{d.regions.map((slug) => <option value={slug} selected={d.region === slug}>{regionName(slug)}</option>)}</select>
        <button class="m-button" type="submit">Filter</button>
      </form>
      {d.mine.length > 0 ? <h2>Your events</h2> : null}
      {d.mine.map((event) => <Row event={event} />)}
      <h2>Coming up</h2>
      {d.events.length === 0 ? <p class="m-card m-muted">No events yet.</p> : null}
      {d.events.map((event) => <Row event={event} />)}
      {d.csrfToken !== null ? (
        <details class="m-card">
          <summary>Host an event</summary>
          <form method="post" action="/events/create" class="m-stack">
            <input type="hidden" name="csrf" value={d.csrfToken} />
            <div class="m-field"><label for="title">Title</label><input id="title" name="title" maxlength="120" required /></div>
            <div class="m-field"><label for="description">Description</label><textarea id="description" name="description" rows="3" maxlength="1000"></textarea></div>
            <div class="m-field"><label for="start">Starts (UTC)</label><input id="start" name="start" type="datetime-local" required /></div>
            <div class="m-field"><label for="end">Ends (UTC)</label><input id="end" name="end" type="datetime-local" required /></div>
            <div class="m-field">
              <label for="evregion">Region (optional)</label>
              <select id="evregion" name="region"><option value="">None</option>{d.regions.map((slug) => <option value={slug}>{regionName(slug)}</option>)}</select>
            </div>
            {d.hostNests.length > 0 ? (
              <div class="m-field">
                <label for="nest">Nest (optional)</label>
                <select id="nest" name="nest"><option value="">None</option>{d.hostNests.map((slug) => <option value={slug}>{slug}</option>)}</select>
              </div>
            ) : null}
            <div class="m-field"><label for="capacity">Capacity (optional)</label><input id="capacity" name="capacity" inputmode="numeric" maxlength="5" /></div>
            {d.staff ? (
              <div class="m-stack">
                <div class="m-field"><label for="kind">Kind</label><select id="kind" name="kind"><option value="community">Community</option><option value="official">Official</option><option value="seasonal">Seasonal</option></select></div>
                <div class="m-field"><label for="feathers">Check-in feathers</label><input id="feathers" name="feathers" inputmode="numeric" maxlength="3" value="0" /></div>
              </div>
            ) : null}
            <button class="m-button" type="submit">Create event</button>
          </form>
        </details>
      ) : null}
    </main>
  )
}