import type { Db } from '../db/database.ts'

export type EventCard = {
  id: string; kind: string; title: string; description: string; startsAt: number; endsAt: number
  regionId: string | null; nestSlug: string | null; hostId: string | null; hostHandle: string | null
  capacity: number | null; going: number; interested: number
  phase: 'scheduled' | 'live' | 'ended' | 'cancelled'; mine: string | null; checkedIn: boolean; rewardFeathers: number
}

type Row = Omit<EventCard, 'phase' | 'checkedIn' | 'rewardFeathers'> & { status: string; checkedInAt: number | null; reward: string }

const SELECT = `SELECT e.id, e.kind, e.title, e.description, e.starts_at AS startsAt, e.ends_at AS endsAt, e.region_id AS regionId,
    n.slug AS nestSlug, e.host_id AS hostId, p.handle AS hostHandle, e.capacity, e.status, e.reward,
    (SELECT COUNT(*) FROM event_rsvps x WHERE x.event_id = e.id AND x.status = 'going') AS going,
    (SELECT COUNT(*) FROM event_rsvps x WHERE x.event_id = e.id AND x.status = 'interested') AS interested,
    r.status AS mine, r.checked_in_at AS checkedInAt
  FROM events e LEFT JOIN nests n ON n.id = e.nest_id LEFT JOIN profiles p ON p.user_id = e.host_id
  LEFT JOIN event_rsvps r ON r.event_id = e.id AND r.user_id = ?
  WHERE e.status != 'draft' AND (e.nest_id IS NULL OR (n.deleted_at IS NULL AND (n.visibility != 'private'
    OR EXISTS (SELECT 1 FROM nest_members m WHERE m.nest_id = n.id AND m.user_id = ? AND m.status = 'active'))))`

function card(row: Row, now: number): EventCard {
  const { status, checkedInAt, reward, ...rest } = row
  const phase = status === 'cancelled' ? 'cancelled' : now >= row.endsAt ? 'ended' : now >= row.startsAt ? 'live' : 'scheduled'
  return { ...rest, phase, checkedIn: checkedInAt !== null, rewardFeathers: (JSON.parse(reward) as { feathers?: number }).feathers ?? 0 }
}

export function listEvents(db: Db, viewerId: string | null, regionId: string | null, now: number, limit = 50): EventCard[] {
  const me = viewerId ?? ''
  return db
    .all<Row>(`${SELECT} AND e.status != 'cancelled' AND e.ends_at > ? AND (? IS NULL OR e.region_id = ?) ORDER BY e.starts_at LIMIT ?`, me, me, now, regionId, regionId, limit)
    .map((row) => card(row, now))
}

export function myEvents(db: Db, userId: string, now: number): EventCard[] {
  return db.all<Row>(`${SELECT} AND r.status IS NOT NULL AND e.status != 'cancelled' AND e.ends_at > ? ORDER BY e.starts_at LIMIT 50`, userId, userId, now).map((row) => card(row, now))
}

export function eventById(db: Db, viewerId: string | null, id: string, now: number): EventCard | null {
  const me = viewerId ?? ''
  const row = db.get<Row>(`${SELECT} AND e.id = ?`, me, me, id)
  return row ? card(row, now) : null
}