import { describe, expect, test } from 'bun:test'
import { wallet } from '../../src/economy/wallet.ts'
import { eventById, listEvents } from '../../src/events/query.ts'
import { EventError, advanceEvents, cancelEvent, checkIn, createEvent, leaveEvent, rsvp } from '../../src/events/service.ts'
import type { EventInput } from '../../src/events/service.ts'
import { addMember, createNest } from '../../src/nests/service.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const NOW = Date.UTC(2026, 10, 29, 12)
const HOUR = 3_600_000
const DAY = 86_400_000
const START = NOW + DAY

const input = (extra: Partial<EventInput> = {}): EventInput => ({
  title: 'Dawn chorus walk', description: '', startsAt: START, endsAt: START + 2 * HOUR, regionId: null, nestSlug: null, capacity: null, kind: 'community', feathers: 0, ...extra
})
const user = (id: string) => ({ id, role: 'user' })

function world() {
  const db = seededDb()
  const [a, b, c, d] = ['alpha', 'bravo', 'charlie', 'delta'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string]
  db.run("UPDATE users SET role = 'moderator' WHERE id = ?", d)
  return { db, a, b, c, d, staff: { id: d, role: 'moderator' } }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof EventError ? error.code : 'other'
  }
  return undefined
}

describe('creating', () => {
  test('validates every field and limits hosts', () => {
    const { db, a, staff } = world()
    const create = (extra: Partial<EventInput>, who = user(a)) => () => createEvent(db, who, input(extra), NOW)
    expect(codeOf(create({ title: 'x' }))).toBe('title_invalid')
    expect(codeOf(create({ description: 'x'.repeat(1001) }))).toBe('description_invalid')
    expect(codeOf(create({ startsAt: NOW + 60_000, endsAt: NOW + 3_600_000 }))).toBe('time_invalid')
    expect(codeOf(create({ endsAt: START + 60_000 }))).toBe('time_invalid')
    expect(codeOf(create({ endsAt: START + 8 * DAY }))).toBe('time_invalid')
    expect(codeOf(create({ startsAt: NOW + 400 * DAY, endsAt: NOW + 400 * DAY + HOUR }))).toBe('time_invalid')
    expect(codeOf(create({ startsAt: Number.NaN }))).toBe('time_invalid')
    expect(codeOf(create({ capacity: 1 }))).toBe('capacity_invalid')
    expect(codeOf(create({ regionId: 'atlantis' }))).toBe('unknown_region')
    expect(codeOf(create({ nestSlug: 'ghost' }))).toBe('unknown_nest')
    expect(codeOf(create({ feathers: 10 }))).toBe('reward_invalid')
    expect(codeOf(create({ kind: 'official', feathers: 10 }))).toBe('forbidden')
    expect(codeOf(create({ kind: 'weird' }))).toBe('forbidden')
    expect(codeOf(create({ kind: 'official', feathers: 501 }, staff))).toBe('reward_invalid')

    const id = createEvent(db, user(a), input({ regionId: 'palearctic', capacity: 5 }), NOW)
    expect(eventById(db, a, id, NOW)).toMatchObject({ phase: 'scheduled', going: 1, mine: 'going', hostHandle: 'alpha', capacity: 5 })
    for (let index = 0; index < 2; index++) createEvent(db, user(a), input(), NOW)
    expect(codeOf(create({}))).toBe('too_many')
    expect(codeOf(create({ kind: 'seasonal', feathers: 50 }, staff))).toBeUndefined()
  })

  test('nest events need a moderator and stay inside private nests', () => {
    const { db, a, b } = world()
    createNest(db, a, { slug: 'club', name: 'Club', description: '', visibility: 'private', regionId: null })
    expect(codeOf(() => createEvent(db, user(b), input({ nestSlug: 'club' }), NOW))).toBe('forbidden')
    const id = createEvent(db, user(a), input({ nestSlug: 'club' }), NOW)
    expect(eventById(db, b, id, NOW)).toBeNull()
    expect(listEvents(db, b, null, NOW).map((event) => event.id)).not.toContain(id)
    expect(codeOf(() => rsvp(db, b, id, 'going', NOW))).toBe('not_found')
    addMember(db, a, 'club', 'bravo')
    expect(eventById(db, b, id, NOW)?.nestSlug).toBe('club')
  })
})

describe('RSVPs', () => {
  test('fill up, wait, and promote in order', () => {
    const { db, a, b, c, d } = world()
    const id = createEvent(db, user(a), input({ capacity: 2 }), NOW)
    expect(rsvp(db, b, id, 'going', NOW)).toBe('going')
    expect(rsvp(db, c, id, 'going', NOW + 1)).toBe('waitlist')
    expect(rsvp(db, c, id, 'going', NOW + 2)).toBe('waitlist')
    expect(rsvp(db, d, id, 'interested', NOW)).toBe('interested')
    expect(eventById(db, a, id, NOW)).toMatchObject({ going: 2, interested: 1 })

    leaveEvent(db, b, id, NOW + 3)
    expect(eventById(db, c, id, NOW)).toMatchObject({ mine: 'going', going: 2 })
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'event.promoted'", c)).not.toBeNull()
    expect(codeOf(() => leaveEvent(db, b, id, NOW))).toBe('not_going')
  })
})

describe('check-in', () => {
  test('pays official events once and adds a species for any event with a region', () => {
    const { db, a, b, c, staff } = world()
    const official = createEvent(db, staff, input({ kind: 'official', feathers: 100, regionId: 'palearctic' }), NOW)
    const community = createEvent(db, user(a), input({ regionId: 'palearctic' }), NOW)
    for (const id of [official, community]) rsvp(db, b, id, 'going', NOW)

    expect(codeOf(() => checkIn(db, b, official, START - 1000))).toBe('not_live')
    expect(codeOf(() => checkIn(db, c, official, START + 1000))).toBe('not_going')
    expect(checkIn(db, b, official, START + 1000)).toEqual({ feathers: 100, spotted: 1 })
    expect(wallet(db, b)?.balance).toBe(100)
    expect(codeOf(() => checkIn(db, b, official, START + 2000))).toBe('already_checked_in')
    expect(codeOf(() => leaveEvent(db, b, official, START + 2000))).toBe('already_checked_in')

    expect(checkIn(db, b, community, START + 3000)).toEqual({ feathers: 0, spotted: 1 })
    expect(wallet(db, b)?.balance).toBe(100)
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM life_list WHERE user_id = ? AND source = 'event'", b)?.n).toBe(2)
    expect(codeOf(() => checkIn(db, c, community, START + 3 * HOUR))).toBe('closed')
  })
})

describe('cancelling and ending', () => {
  test('only the host or staff cancel, and attendees are told', () => {
    const { db, a, b, c, d, staff } = world()
    const id = createEvent(db, user(a), input(), NOW)
    rsvp(db, b, id, 'going', NOW)
    rsvp(db, c, id, 'interested', NOW)
    expect(codeOf(() => cancelEvent(db, user(b), id, NOW))).toBe('forbidden')
    cancelEvent(db, user(a), id, NOW)
    for (const person of [b, c]) expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'event.cancelled'", person)).not.toBeNull()
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'event.cancelled'", a)).toBeNull()
    expect(eventById(db, b, id, NOW)?.phase).toBe('cancelled')
    expect(codeOf(() => rsvp(db, d, id, 'going', NOW))).toBe('closed')
    expect(listEvents(db, b, null, NOW).map((event) => event.id)).not.toContain(id)
    expect(codeOf(() => cancelEvent(db, user(a), id, NOW))).toBe('closed')

    const second = createEvent(db, user(a), input(), NOW)
    cancelEvent(db, staff, second, NOW)
    expect(eventById(db, a, second, NOW)?.phase).toBe('cancelled')
  })

  test('the hourly job persists live and ended', () => {
    const { db, a } = world()
    const id = createEvent(db, user(a), input(), NOW)
    const status = () => db.get<{ status: string }>('SELECT status FROM events WHERE id = ?', id)?.status
    advanceEvents(db, NOW)
    expect(status()).toBe('scheduled')
    advanceEvents(db, START + 1)
    expect(status()).toBe('live')
    advanceEvents(db, START + 3 * HOUR)
    expect(status()).toBe('ended')
  })
})