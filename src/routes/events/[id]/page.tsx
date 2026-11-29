/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../../regions/query.ts'
import type { loader } from './page.server.ts'

const stamp = (at: number): string => `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`

export default function EventPage(props: PageProps<ParamsOf<'/events/[id]'>, LoaderData<typeof loader>>): Child {
  const { event, csrfToken } = props.data
  const open = event.phase === 'scheduled' || event.phase === 'live'
  const full = event.capacity !== null && event.going >= event.capacity
  const act = (path: string, label: string, fields: Record<string, string> = {}): Child => (
    <form method="post" action={path}>
      <input type="hidden" name="csrf" value={csrfToken ?? ''} /><input type="hidden" name="id" value={event.id} />
      {Object.entries(fields).map(([name, value]) => <input type="hidden" name={name} value={value} />)}
      <button class="m-button" type="submit">{label}</button>
    </form>
  )
  return (
    <main class="m-shell m-stack">
      <p><a href="/events">All events</a></p>
      <section class="m-card m-stack">
        <h1>{event.title}</h1>
        <p class="m-muted">{event.kind} · {event.phase} · {stamp(event.startsAt)} to {stamp(event.endsAt)}</p>
        <p class="m-muted">
          {event.hostHandle !== null ? <span>Hosted by <a href={`/u/${event.hostHandle}`}>@{event.hostHandle}</a></span> : null}
          {event.regionId !== null ? <span> · <a href={`/regions/${event.regionId}`}>{regionName(event.regionId)}</a></span> : null}
          {event.nestSlug !== null ? <span> · <a href={`/n/${event.nestSlug}`}>n/{event.nestSlug}</a></span> : null}
        </p>
        {event.description !== '' ? <p class="m-body">{event.description}</p> : null}
        <p>{event.going} going{event.capacity !== null ? ` of ${event.capacity}` : ''} · {event.interested} interested</p>
        {event.rewardFeathers > 0 ? <p class="m-muted">Check in while it is live to earn {event.rewardFeathers} feathers.</p> : null}
        {props.data.error !== null ? <p class="m-error" role="alert">{props.data.error}</p> : null}
        {event.mine !== null ? <p><strong>You: {event.mine}{event.checkedIn ? ', checked in' : ''}</strong></p> : null}
      </section>
      {csrfToken !== null && !props.data.canCancel ? <p><a href={`/report?type=event&id=${event.id}`}>Report</a></p> : null}
      {csrfToken !== null && open ? (
        <div class="m-choice">
          {event.mine !== 'going' && event.mine !== 'waitlist' ? act('/events/rsvp', full ? 'Join the waitlist' : 'Going', { status: 'going' }) : null}
          {event.mine !== 'interested' && event.mine === null ? act('/events/rsvp', 'Interested', { status: 'interested' }) : null}
          {event.phase === 'live' && event.mine === 'going' && !event.checkedIn ? act('/events/checkin', 'Check in') : null}
          {event.mine !== null && !event.checkedIn ? act('/events/leave', 'Leave') : null}
          {props.data.canCancel ? act('/events/cancel', 'Cancel event') : null}
        </div>
      ) : null}
    </main>
  )
}