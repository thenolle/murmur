import { describe, expect, test } from 'bun:test'
import { lifeList, setNote } from '../../src/world/lifelist.ts'
import { WorldError } from '../../src/world/errors.ts'
import { advanceJourneys, currentSeason, ensureJourney, pastJourneys, skipJourney } from '../../src/world/seasons.ts'
import { followUser } from '../../src/social/graph.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const AUTUMN = Date.UTC(2026, 7, 16, 1)

function world() {
  const db = seededDb()
  const a = hatchedUser(db, 'alpha')
  const b = hatchedUser(db, 'bravo')
  const species = db.get<{ id: string }>('SELECT species_id AS id FROM profiles WHERE user_id = ?', a)?.id ?? ''
  db.run('DELETE FROM species_regions WHERE species_id = ?', species)
  db.run("INSERT INTO species_regions (species_id, region_id, presence) VALUES (?, 'palearctic', 'breeding'), (?, 'afrotropics', 'wintering')", species, species)
  return { db, a, b, species }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof WorldError ? error.code : 'other'
  }
  return undefined
}

describe('seasons', () => {
  test('cover the whole year without gaps and are created once', () => {
    const { db } = world()
    expect(currentSeason(db, Date.UTC(2026, 10, 29)).slug).toBe('2026-autumn')
    expect(currentSeason(db, Date.UTC(2026, 11, 1)).slug).toBe('2026-winter')
    expect(currentSeason(db, Date.UTC(2027, 0, 15)).slug).toBe('2026-winter')
    expect(currentSeason(db, Date.UTC(2027, 3, 1)).kind).toBe('spring_migration')
    expect(currentSeason(db, Date.UTC(2026, 6, 1)).kind).toBe('breeding')
    const before = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM seasons')?.n
    currentSeason(db, Date.UTC(2026, 10, 29))
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM seasons')?.n).toBe(before)
  })
})

describe('journeys', () => {
  test('are planned from breeding and wintering regions, in the right direction', () => {
    const { db, a } = world()
    const autumn = ensureJourney(db, a, AUTUMN)
    expect(autumn).toMatchObject({ from: 'palearctic', to: 'afrotropics', status: 'scheduled' })
    expect(ensureJourney(db, a, AUTUMN + 1000)).toEqual(autumn)
    expect(autumn?.departsAt).toBeGreaterThan(AUTUMN)
    expect(ensureJourney(db, a, Date.UTC(2027, 3, 10))).toMatchObject({ from: 'afrotropics', to: 'palearctic' })
    expect(ensureJourney(db, a, Date.UTC(2026, 6, 1))).toBeNull()
    expect(ensureJourney(db, a, Date.UTC(2026, 11, 20))).toBeNull()
  })

  test('depart, arrive, move the bird home, spot species and notify', () => {
    const { db, a } = world()
    const trip = ensureJourney(db, a, AUTUMN)
    if (!trip) throw new Error('expected a journey')
    advanceJourneys(db, trip.departsAt - 1000)
    expect(db.get<{ status: string }>('SELECT status FROM journeys WHERE id = ?', trip.id)?.status).toBe('scheduled')
    expect(ensureJourney(db, a, trip.departsAt + 1000)?.status).toBe('flying')
    advanceJourneys(db, trip.departsAt + 1000)
    expect(db.get<{ status: string }>('SELECT status FROM journeys WHERE id = ?', trip.id)?.status).toBe('flying')

    expect(advanceJourneys(db, trip.arrivesAt).arrived).toBeGreaterThanOrEqual(1)
    expect(db.get<{ region: string }>('SELECT region_id AS region FROM profiles WHERE user_id = ?', a)?.region).toBe('afrotropics')
    const spotted = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM life_list WHERE user_id = ? AND source = 'migration'", a)?.n ?? 0
    expect(spotted).toBeGreaterThan(0)
    expect(spotted).toBeLessThanOrEqual(3)
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'journey.arrived'", a)).not.toBeNull()
    expect(pastJourneys(db, a)).toHaveLength(1)
    advanceJourneys(db, trip.arrivesAt + 1000)
    expect(pastJourneys(db, a)).toHaveLength(1)
  })

  test('a skipped journey never moves the bird, and only scheduled ones can be skipped', () => {
    const { db, a, b } = world()
    const trip = ensureJourney(db, a, AUTUMN)
    if (!trip) throw new Error('expected a journey')
    expect(codeOf(() => skipJourney(db, b, AUTUMN))).toBe('not_found')
    skipJourney(db, a, AUTUMN)
    expect(ensureJourney(db, a, AUTUMN)?.status).toBe('skipped')
    expect(codeOf(() => skipJourney(db, a, AUTUMN))).toBe('not_found')

    const otherTrip = ensureJourney(db, b, AUTUMN)
    if (!otherTrip) throw new Error('expected another journey')
    expect(codeOf(() => skipJourney(db, b, otherTrip.departsAt))).toBe('not_found')

    const later = Math.max(trip.arrivesAt, otherTrip.arrivesAt) + DAY_MS
    advanceJourneys(db, later)
    expect(db.get<{ region: string | null }>('SELECT region_id AS region FROM profiles WHERE user_id = ?', a)?.region).toBe('palearctic')
    expect(codeOf(() => skipJourney(db, a, later))).toBe('not_found')
    expect(codeOf(() => skipJourney(db, b, later))).toBe('not_found')
  })
})

const DAY_MS = 86_400_000

describe('life list', () => {
  test('shows friends live, keeps notes and refuses unknown species', () => {
    const { db, a, b, species } = world()
    expect(lifeList(db, a, 'en')).toMatchObject({ seen: 0 })
    followUser(db, a, b)
    const bravoSpecies = db.get<{ id: string }>('SELECT species_id AS id FROM profiles WHERE user_id = ?', b)?.id ?? ''
    const list = lifeList(db, a, 'en')
    expect(list.entries.map((entry) => [entry.speciesId, entry.source])).toEqual([[bravoSpecies, 'friend']])
    expect(list.total).toBeGreaterThan(list.seen)

    setNote(db, a, bravoSpecies, '  seen at the feeder ')
    expect(lifeList(db, a, 'en').entries[0]).toMatchObject({ note: 'seen at the feeder', source: 'friend' })
    setNote(db, a, bravoSpecies, 'updated')
    expect(lifeList(db, a, 'en').entries[0]?.note).toBe('updated')

    const stranger = species === bravoSpecies ? 'nope-not-a-species' : species
    expect(codeOf(() => setNote(db, a, stranger, 'x'))).toBe('not_found')
    expect(codeOf(() => setNote(db, a, bravoSpecies, 'x'.repeat(201)))).toBe('bad_note')
    expect(codeOf(() => setNote(db, a, bravoSpecies, 'two\nlines'))).toBe('bad_note')
  })
})