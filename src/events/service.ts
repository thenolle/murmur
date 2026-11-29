import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { credit } from '../economy/wallet.ts'
import { size } from '../posts/text.ts'
import { spotSpecies } from '../world/lifelist.ts'
import { eventById } from './query.ts'

type EventErrorCode =
  | 'title_invalid' | 'description_invalid' | 'time_invalid' | 'capacity_invalid' | 'reward_invalid' | 'unknown_region' | 'unknown_nest'
  | 'forbidden' | 'too_many' | 'not_found' | 'closed' | 'not_going' | 'not_live' | 'already_checked_in'

export class EventError extends Error {
  readonly code: EventErrorCode

  constructor(code: EventErrorCode) {
    super(code)
    this.name = 'EventError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  title_invalid: 'Give the event a title of 2 to 120 characters.',
  description_invalid: 'The description can be up to 1000 characters.',
  time_invalid: 'Events start at least 10 minutes from now, within a year, and last 15 minutes to 7 days.',
  capacity_invalid: 'Capacity must be a whole number from 2 to 10000.',
  reward_invalid: 'Only official events can give up to 500 feathers.',
  unknown_region: 'That region could not be found.',
  unknown_nest: 'That nest could not be found.',
  forbidden: 'You cannot do that.',
  too_many: 'You can host 3 upcoming events at a time.',
  not_found: 'That event could not be found.',
  closed: 'This event is over or cancelled.',
  not_going: 'Only birds that are going can do that.',
  not_live: 'Check-in opens when the event starts.',
  already_checked_in: 'You already checked in.'
}

export const eventText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))

export type EventInput = {
  title: string; description: string; startsAt: number; endsAt: number; regionId: string | null
  nestSlug: string | null; capacity: number | null; kind: string; feathers: number
}

const MINUTE = 60_000
const DAY = 86_400_000
const isStaff = (role: string): boolean => role === 'moderator' || role === 'admin'

const tell = (db: Db, userId: string, kind: string, eventId: string, now: number): void => {
  db.run("INSERT INTO notifications (id, user_id, kind, ref_type, ref_id, created_at) VALUES (?, ?, ?, 'event', ?, ?)", newId(now), userId, kind, eventId, now)
}

export function createEvent(db: Db, creator: { id: string; role: string }, input: EventInput, now: number = Date.now()): string {
  const title = input.title.normalize('NFC').replace(/\s+/g, ' ').trim()
  const description = input.description.normalize('NFC').trim()
  if (size(title) < 2 || size(title) > 120 || /\p{C}/u.test(title)) throw new EventError('title_invalid')
  if (size(description) > 1000) throw new EventError('description_invalid')
  const length = input.endsAt - input.startsAt
  if (!Number.isFinite(length) || input.startsAt < now + 10 * MINUTE || input.startsAt > now + 365 * DAY || length < 15 * MINUTE || length > 7 * DAY) {
    throw new EventError('time_invalid')
  }
  if (input.capacity !== null && (!Number.isInteger(input.capacity) || input.capacity < 2 || input.capacity > 10_000)) throw new EventError('capacity_invalid')
  if (!['community', 'official', 'seasonal'].includes(input.kind) || (input.kind !== 'community' && !isStaff(creator.role))) throw new EventError('forbidden')
  if (!Number.isInteger(input.feathers) || input.feathers < 0 || input.feathers > 500 || (input.kind === 'community' && input.feathers !== 0)) throw new EventError('reward_invalid')

  return db.transaction((tx) => {
    if (tx.get('SELECT 1 AS found FROM profiles WHERE user_id = ?', creator.id) === null) throw new EventError('forbidden')
    if (input.regionId !== null && tx.get('SELECT 1 AS found FROM regions WHERE id = ?', input.regionId) === null) throw new EventError('unknown_region')
    let nestId: string | null = null
    if (input.nestSlug !== null) {
      const nest = tx.get<{ id: string }>('SELECT id FROM nests WHERE slug = ? AND deleted_at IS NULL', input.nestSlug.trim().toLowerCase())
      if (!nest) throw new EventError('unknown_nest')
      const seat = tx.get<{ role: string }>("SELECT role FROM nest_members WHERE nest_id = ? AND user_id = ? AND status = 'active'", nest.id, creator.id)
      if (seat?.role !== 'owner' && seat?.role !== 'moderator') throw new EventError('forbidden')
      nestId = nest.id
    }
    if (!isStaff(creator.role)) {
      const hosted = tx.get<{ n: number }>("SELECT COUNT(*) AS n FROM events WHERE host_id = ? AND status IN ('scheduled', 'live') AND ends_at > ?", creator.id, now)?.n ?? 0
      if (hosted >= 3) throw new EventError('too_many')
    }
    const id = newId(now)
    tx.run(
      `INSERT INTO events (id, kind, title, description, region_id, nest_id, host_id, starts_at, ends_at, capacity, reward, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
      id, input.kind, title, description, input.regionId, nestId, creator.id, input.startsAt, input.endsAt, input.capacity, JSON.stringify({ feathers: input.feathers }), now
    )
    tx.run("INSERT INTO event_rsvps (event_id, user_id, status, created_at) VALUES (?, ?, 'going', ?)", id, creator.id, now)
    return id
  })
}

function promote(db: Db, eventId: string, capacity: number | null, now: number): void {
  if (capacity === null) return
  const going = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM event_rsvps WHERE event_id = ? AND status = 'going'", eventId)?.n ?? 0
  const next = db.all<{ userId: string }>(
    "SELECT user_id AS userId FROM event_rsvps WHERE event_id = ? AND status = 'waitlist' ORDER BY created_at, user_id LIMIT ?", eventId, Math.max(0, capacity - going)
  )
  for (const row of next) {
    db.run("UPDATE event_rsvps SET status = 'going' WHERE event_id = ? AND user_id = ?", eventId, row.userId)
    tell(db, row.userId, 'event.promoted', eventId, now)
  }
}

export function rsvp(db: Db, userId: string, eventId: string, want: 'going' | 'interested', now: number = Date.now()): string {
  return db.transaction((tx) => {
    const event = eventById(tx, userId, eventId, now)
    if (!event) throw new EventError('not_found')
    if (event.phase === 'ended' || event.phase === 'cancelled') throw new EventError('closed')
    if (event.mine === want || (want === 'going' && event.mine === 'waitlist')) return event.mine
    if (event.checkedIn) throw new EventError('already_checked_in')
    const status = want === 'going' && event.capacity !== null && event.going >= event.capacity ? 'waitlist' : want
    tx.run(
      'INSERT INTO event_rsvps (event_id, user_id, status, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status, created_at = excluded.created_at',
      eventId, userId, status, now
    )
    if (event.mine === 'going') promote(tx, eventId, event.capacity, now)
    return status
  })
}

export function leaveEvent(db: Db, userId: string, eventId: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const event = eventById(tx, userId, eventId, now)
    if (!event) throw new EventError('not_found')
    if (event.phase === 'ended' || event.phase === 'cancelled') throw new EventError('closed')
    if (event.mine === null) throw new EventError('not_going')
    if (event.checkedIn) throw new EventError('already_checked_in')
    tx.run('DELETE FROM event_rsvps WHERE event_id = ? AND user_id = ?', eventId, userId)
    if (event.mine === 'going') promote(tx, eventId, event.capacity, now)
  })
}

export function checkIn(db: Db, userId: string, eventId: string, now: number = Date.now()): { feathers: number; spotted: number } {
  return db.transaction((tx) => {
    const event = eventById(tx, userId, eventId, now)
    if (!event) throw new EventError('not_found')
    if (event.phase === 'ended' || event.phase === 'cancelled') throw new EventError('closed')
    if (event.phase !== 'live') throw new EventError('not_live')
    if (event.mine !== 'going') throw new EventError('not_going')
    if (event.checkedIn) throw new EventError('already_checked_in')
    tx.run('UPDATE event_rsvps SET checked_in_at = ? WHERE event_id = ? AND user_id = ?', now, eventId, userId)
    let feathers = 0
    if (event.kind !== 'community' && event.rewardFeathers > 0 && credit(tx, userId, event.rewardFeathers, 'event', { type: 'event', id: eventId }, `event:${eventId}:${userId}`, now)) {
      feathers = event.rewardFeathers
      tx.run('UPDATE event_rsvps SET rewarded_at = ? WHERE event_id = ? AND user_id = ?', now, eventId, userId)
    }
    const spotted = event.regionId === null ? 0 : spotSpecies(tx, userId, event.regionId, eventId, now, 1, 'event')
    return { feathers, spotted }
  })
}

export function cancelEvent(db: Db, actor: { id: string; role: string }, eventId: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const event = eventById(tx, actor.id, eventId, now)
    if (!event) throw new EventError('not_found')
    if (!isStaff(actor.role) && event.hostId !== actor.id) throw new EventError('forbidden')
    if (event.phase === 'ended' || event.phase === 'cancelled') throw new EventError('closed')
    tx.run("UPDATE events SET status = 'cancelled' WHERE id = ?", eventId)
    for (const row of tx.all<{ userId: string }>('SELECT user_id AS userId FROM event_rsvps WHERE event_id = ? AND user_id != ?', eventId, actor.id)) {
      tell(tx, row.userId, 'event.cancelled', eventId, now)
    }
  })
}

export function advanceEvents(db: Db, now: number = Date.now()): void {
  db.transaction((tx) => {
    tx.run("UPDATE events SET status = 'live' WHERE status = 'scheduled' AND starts_at <= ? AND ends_at > ?", now, now)
    tx.run("UPDATE events SET status = 'ended' WHERE status IN ('scheduled', 'live') AND ends_at <= ?", now)
  })
}