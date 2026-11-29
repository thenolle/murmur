import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { WorldError } from './errors.ts'
import { spotSpecies } from './lifelist.ts'

const DAY = 86_400_000
const hash = (value: string): number => Number(BigInt.asUintN(32, BigInt(Bun.hash(value))))

export type Season = { id: string; slug: string; kind: string; startsAt: number; endsAt: number }
export type JourneyView = { id: string; season: string; from: string; to: string; departsAt: number; arrivesAt: number; status: string }

function ensureSeasons(db: Db, now: number): void {
  const year = new Date(now).getUTCFullYear()
  for (const y of [year - 1, year]) {
    const at = (month: number, day: number): number => Date.UTC(y, month, day)
    const rows: [string, string, number, number][] = [
      [`${y}-spring`, 'spring_migration', at(2, 1), at(5, 1)],
      [`${y}-breeding`, 'breeding', at(5, 1), at(7, 16)],
      [`${y}-autumn`, 'autumn_migration', at(7, 16), at(11, 1)],
      [`${y}-winter`, 'winter', at(11, 1), Date.UTC(y + 1, 2, 1)]
    ]
    for (const [slug, kind, from, to] of rows) {
      db.run('INSERT INTO seasons (id, slug, kind, name_key, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO NOTHING', newId(from), slug, kind, `season.${kind}`, from, to)
    }
  }
}

export function currentSeason(db: Db, now: number): Season {
  ensureSeasons(db, now)
  const season = db.get<Season>('SELECT id, slug, kind, starts_at AS startsAt, ends_at AS endsAt FROM seasons WHERE starts_at <= ? AND ends_at > ?', now, now)
  if (!season) throw new Error('no season covers this moment')
  return season
}

function ensureRoutes(db: Db, season: Season): void {
  if (season.kind !== 'spring_migration' && season.kind !== 'autumn_migration') return
  const spring = season.kind === 'spring_migration'
  db.run(
    `INSERT INTO migration_routes (season_id, species_id, from_region_id, to_region_id)
     SELECT ?, w.species_id, ${spring ? 'w.region_id' : 'b.region_id'}, ${spring ? 'b.region_id' : 'w.region_id'}
     FROM (SELECT species_id, MIN(region_id) AS region_id FROM species_regions WHERE presence = 'wintering' GROUP BY species_id) w
     JOIN (SELECT species_id, MIN(region_id) AS region_id FROM species_regions WHERE presence = 'breeding' GROUP BY species_id) b ON b.species_id = w.species_id
     WHERE w.region_id != b.region_id ON CONFLICT DO NOTHING`,
    season.id
  )
}

type Stored = Omit<JourneyView, 'status'> & { stored: string }

function journeyOf(db: Db, userId: string, seasonId: string, now: number): JourneyView | null {
  const row = db.get<Stored>(
    `SELECT j.id, s.slug AS season, j.from_region_id AS "from", j.to_region_id AS "to", j.departs_at AS departsAt, j.arrives_at AS arrivesAt, j.status AS stored
     FROM journeys j JOIN seasons s ON s.id = j.season_id WHERE j.user_id = ? AND j.season_id = ?`,
    userId, seasonId
  )
  if (!row) return null
  const { stored, ...rest } = row
  const status = stored === 'skipped' ? 'skipped' : now >= row.arrivesAt ? 'arrived' : now >= row.departsAt ? 'flying' : 'scheduled'
  return { ...rest, status }
}

export function ensureJourney(db: Db, userId: string, now: number = Date.now()): JourneyView | null {
  return db.transaction((tx) => {
    const season = currentSeason(tx, now)
    ensureRoutes(tx, season)
    const existing = journeyOf(tx, userId, season.id, now)
    if (existing) return existing
    const route = tx.get<{ from: string; to: string }>(
      `SELECT r.from_region_id AS "from", r.to_region_id AS "to" FROM migration_routes r JOIN profiles p ON p.species_id = r.species_id
       WHERE r.season_id = ? AND p.user_id = ?`,
      season.id, userId
    )
    if (!route) return null
    const seed = hash(`${userId}:${season.slug}`)
    const departs = season.startsAt + (1 + (seed % 20)) * DAY + 12 * 3_600_000
    const arrives = departs + (3 + (Math.floor(seed / 20) % 6)) * DAY
    tx.run('INSERT INTO journeys (id, user_id, season_id, from_region_id, to_region_id, departs_at, arrives_at) VALUES (?, ?, ?, ?, ?, ?, ?)', newId(now), userId, season.id, route.from, route.to, departs, arrives)
    tx.run('UPDATE profiles SET region_id = COALESCE(region_id, ?) WHERE user_id = ?', route.from, userId)
    return journeyOf(tx, userId, season.id, now)
  })
}

export function skipJourney(db: Db, userId: string, now: number = Date.now()): void {
  const season = currentSeason(db, now)
  const changes = db.run(
    "UPDATE journeys SET status = 'skipped' WHERE user_id = ? AND season_id = ? AND status = 'scheduled' AND departs_at > ?", userId, season.id, now
  ).changes
  if (changes === 0) throw new WorldError('not_found')
}

export function advanceJourneys(db: Db, now: number = Date.now()): { arrived: number } {
  return db.transaction((tx) => {
    const season = currentSeason(tx, now)
    ensureRoutes(tx, season)
    const missing = tx.all<{ id: string }>(
      `SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id JOIN migration_routes r ON r.species_id = p.species_id AND r.season_id = ?
       WHERE u.status = 'active' AND NOT EXISTS (SELECT 1 FROM journeys j WHERE j.user_id = p.user_id AND j.season_id = ?)`,
      season.id, season.id
    )
    for (const row of missing) ensureJourney(tx, row.id, now)
    tx.run("UPDATE journeys SET status = 'flying' WHERE status = 'scheduled' AND departs_at <= ? AND arrives_at > ?", now, now)
    const done = tx.all<{ id: string; userId: string; to: string }>(
      `SELECT id, user_id AS userId, to_region_id AS "to" FROM journeys WHERE status IN ('scheduled', 'flying') AND arrives_at <= ?`, now
    )
    for (const journey of done) {
      tx.run("UPDATE journeys SET status = 'arrived' WHERE id = ?", journey.id)
      tx.run('UPDATE profiles SET region_id = ?, updated_at = ? WHERE user_id = ?', journey.to, now, journey.userId)
      spotSpecies(tx, journey.userId, journey.to, journey.id, now)
      tx.run("INSERT INTO notifications (id, user_id, kind, ref_type, ref_id, created_at) VALUES (?, ?, 'journey.arrived', 'region', ?, ?)", newId(now), journey.userId, journey.to, now)
    }
    return { arrived: done.length }
  })
}

export function pastJourneys(db: Db, userId: string, limit = 5): { season: string; from: string; to: string; arrivedAt: number }[] {
  return db.all(
    `SELECT s.slug AS season, j.from_region_id AS "from", j.to_region_id AS "to", j.arrives_at AS arrivedAt
     FROM journeys j JOIN seasons s ON s.id = j.season_id WHERE j.user_id = ? AND j.status = 'arrived' ORDER BY j.arrives_at DESC LIMIT ?`,
    userId, limit
  )
}