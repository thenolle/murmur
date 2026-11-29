import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { relation } from '../social/graph.ts'
import { size } from '../posts/text.ts'

export type NestErrorCode =
  | 'slug_invalid' | 'slug_taken' | 'name_invalid' | 'description_invalid' | 'visibility_invalid' | 'unknown_region'
  | 'too_many' | 'not_found' | 'forbidden' | 'banned' | 'already_member' | 'pending' | 'is_owner' | 'unknown_user'
  | 'blocked' | 'rule_invalid' | 'too_many_rules'

export class NestError extends Error {
  readonly code: NestErrorCode

  constructor(code: NestErrorCode) {
    super(code)
    this.name = 'NestError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  slug_invalid: 'Addresses use 3 to 30 lowercase letters, numbers and dashes, and cannot start or end with a dash.',
  slug_taken: 'That address is taken.',
  name_invalid: 'Names need 2 to 60 characters.',
  description_invalid: 'Descriptions can be up to 1000 characters.',
  visibility_invalid: 'Pick public, restricted or private.',
  unknown_region: 'Unknown region.',
  too_many: 'You can own up to 5 nests.',
  not_found: 'That nest or member could not be found.',
  forbidden: 'You cannot do that here.',
  banned: 'You are banned from this nest.',
  already_member: 'You are already a member.',
  pending: 'Your request is waiting for a moderator.',
  is_owner: 'Owners must hand the nest over or delete it first.',
  unknown_user: 'No bird with that handle.',
  blocked: 'You cannot add that bird.',
  rule_invalid: 'Rules need a title of up to 80 characters and a body of up to 500.',
  too_many_rules: 'A nest can have up to 10 rules.'
}

export const nestText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))

export type NestInput = { slug: string; name: string; description: string; visibility: string; regionId: string | null }
type Role = 'member' | 'moderator' | 'owner'
type Seat = { role: Role; status: 'active' | 'pending' | 'banned' }
export type MemberAction = 'approve' | 'deny' | 'kick' | 'ban' | 'unban' | 'promote' | 'demote'

const chatRole: Record<Role, string> = { owner: 'owner', moderator: 'admin', member: 'member' }

function clean(db: Db, input: NestInput): NestInput {
  const slug = input.slug.trim().toLowerCase()
  const name = input.name.normalize('NFC').replace(/\s+/g, ' ').trim()
  const description = input.description.normalize('NFC').replace(/\r\n/g, '\n').trim()
  if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(slug)) throw new NestError('slug_invalid')
  if (size(name) < 2 || size(name) > 60 || /\p{C}/u.test(name)) throw new NestError('name_invalid')
  if (size(description) > 1000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(description)) throw new NestError('description_invalid')
  if (!['public', 'restricted', 'private'].includes(input.visibility)) throw new NestError('visibility_invalid')
  if (input.regionId !== null && db.get('SELECT 1 AS found FROM regions WHERE id = ?', input.regionId) === null) throw new NestError('unknown_region')
  return { slug, name, description, visibility: input.visibility, regionId: input.regionId }
}

function find(db: Db, slug: string): { id: string; name: string; ownerId: string; visibility: string } {
  const nest = db.get<{ id: string; name: string; ownerId: string; visibility: string }>(
    'SELECT id, name, owner_id AS ownerId, visibility FROM nests WHERE slug = ? AND deleted_at IS NULL', slug.trim().toLowerCase()
  )
  if (!nest) throw new NestError('not_found')
  return nest
}

const seatOf = (db: Db, nestId: string, userId: string): Seat | null =>
  db.get<Seat>('SELECT role, status FROM nest_members WHERE nest_id = ? AND user_id = ?', nestId, userId)

const hatched = (db: Db, userId: string): boolean =>
  db.get("SELECT 1 AS found FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status = 'active'", userId) !== null

function idOf(db: Db, handle: string): string {
  const row = db.get<{ id: string }>(
    "SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.handle = ? AND u.status = 'active'", handle.trim().toLowerCase()
  )
  if (!row) throw new NestError('unknown_user')
  return row.id
}

function syncChat(db: Db, nestId: string, userId: string, role: Role, status: 'active' | 'removed', now: number): void {
  const chat = db.get<{ id: string }>('SELECT id FROM conversations WHERE nest_id = ?', nestId)
  if (!chat) return
  db.run(
    `INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(conversation_id, user_id) DO UPDATE SET status = excluded.status, role = excluded.role`,
    chat.id, userId, chatRole[role], status, now
  )
}

export function createNest(db: Db, ownerId: string, input: NestInput, now: number = Date.now()): string {
  const data = clean(db, input)
  return db.transaction((tx) => {
    if (!hatched(tx, ownerId)) throw new NestError('forbidden')
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM nests WHERE owner_id = ? AND deleted_at IS NULL', ownerId)?.n ?? 0) >= 5) throw new NestError('too_many')
    if (tx.get('SELECT 1 AS found FROM nests WHERE slug = ?', data.slug) !== null) throw new NestError('slug_taken')
    const id = newId(now)
    tx.run(
      'INSERT INTO nests (id, slug, name, description, region_id, owner_id, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, data.slug, data.name, data.description, data.regionId, ownerId, data.visibility, now
    )
    tx.run("INSERT INTO nest_members (nest_id, user_id, role, status, joined_at) VALUES (?, ?, 'owner', 'active', ?)", id, ownerId, now)
    tx.run("INSERT INTO conversations (id, kind, title, nest_id, created_by, created_at) VALUES (?, 'nest', ?, ?, ?, ?)", newId(now), data.name, id, ownerId, now)
    syncChat(tx, id, ownerId, 'owner', 'active', now)
    return data.slug
  })
}

export function joinNest(db: Db, userId: string, slug: string, now: number = Date.now()): 'active' | 'pending' {
  return db.transaction((tx) => {
    const nest = find(tx, slug)
    const seat = seatOf(tx, nest.id, userId)
    if (seat?.status === 'banned') throw new NestError('banned')
    if (seat?.status === 'active') throw new NestError('already_member')
    if (seat?.status === 'pending') throw new NestError('pending')
    if (nest.visibility === 'private' || !hatched(tx, userId)) throw new NestError('forbidden')
    const status = nest.visibility === 'public' ? 'active' : 'pending'
    tx.run("INSERT INTO nest_members (nest_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', ?, ?)", nest.id, userId, status, now)
    if (status === 'active') syncChat(tx, nest.id, userId, 'member', 'active', now)
    return status
  })
}

export function leaveNest(db: Db, userId: string, slug: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const nest = find(tx, slug)
    const seat = seatOf(tx, nest.id, userId)
    if (!seat || seat.status === 'banned') throw new NestError('not_found')
    if (seat.role === 'owner') throw new NestError('is_owner')
    tx.run('DELETE FROM nest_members WHERE nest_id = ? AND user_id = ?', nest.id, userId)
    syncChat(tx, nest.id, userId, 'member', 'removed', now)
  })
}

function staff(db: Db, nestId: string, actorId: string): Seat {
  const seat = seatOf(db, nestId, actorId)
  if (!seat || seat.status !== 'active' || seat.role === 'member') throw new NestError('forbidden')
  return seat
}

export function addMember(db: Db, actorId: string, slug: string, handle: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const nest = find(tx, slug)
    staff(tx, nest.id, actorId)
    const target = idOf(tx, handle)
    const rel = relation(tx, actorId, target, now)
    if (rel.blocked || rel.blockedBy) throw new NestError('blocked')
    const seat = seatOf(tx, nest.id, target)
    if (seat?.status === 'banned') throw new NestError('banned')
    if (seat?.status === 'active') throw new NestError('already_member')
    tx.run(
      `INSERT INTO nest_members (nest_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', 'active', ?)
       ON CONFLICT(nest_id, user_id) DO UPDATE SET status = 'active'`,
      nest.id, target, now
    )
    syncChat(tx, nest.id, target, 'member', 'active', now)
  })
}

export function manageMember(db: Db, actorId: string, slug: string, handle: string, action: MemberAction, now: number = Date.now()): void {
  db.transaction((tx) => {
    const nest = find(tx, slug)
    const actor = staff(tx, nest.id, actorId)
    const targetId = idOf(tx, handle)
    const target = seatOf(tx, nest.id, targetId)
    if (!target) throw new NestError('not_found')
    if (target.role === 'owner' || targetId === actorId) throw new NestError('forbidden')
    if (actor.role === 'moderator' && target.role === 'moderator') throw new NestError('forbidden')
    if ((action === 'promote' || action === 'demote') && actor.role !== 'owner') throw new NestError('forbidden')

    const drop = () => tx.run('DELETE FROM nest_members WHERE nest_id = ? AND user_id = ?', nest.id, targetId)
    const need = (status: Seat['status'], role?: Role) => {
      if (target.status !== status || (role !== undefined && target.role !== role)) throw new NestError('not_found')
    }
    switch (action) {
      case 'approve':
        need('pending')
        tx.run("UPDATE nest_members SET status = 'active' WHERE nest_id = ? AND user_id = ?", nest.id, targetId)
        syncChat(tx, nest.id, targetId, 'member', 'active', now)
        break
      case 'deny':
        need('pending')
        drop()
        break
      case 'kick':
        need('active')
        drop()
        syncChat(tx, nest.id, targetId, 'member', 'removed', now)
        break
      case 'ban':
        if (target.status === 'banned') throw new NestError('not_found')
        tx.run("UPDATE nest_members SET status = 'banned', role = 'member' WHERE nest_id = ? AND user_id = ?", nest.id, targetId)
        syncChat(tx, nest.id, targetId, 'member', 'removed', now)
        break
      case 'unban':
        need('banned')
        drop()
        break
      case 'promote':
        need('active', 'member')
        tx.run("UPDATE nest_members SET role = 'moderator' WHERE nest_id = ? AND user_id = ?", nest.id, targetId)
        syncChat(tx, nest.id, targetId, 'moderator', 'active', now)
        break
      case 'demote':
        need('active', 'moderator')
        tx.run("UPDATE nest_members SET role = 'member' WHERE nest_id = ? AND user_id = ?", nest.id, targetId)
        syncChat(tx, nest.id, targetId, 'member', 'active', now)
        break
    }
  })
}

function owned(db: Db, ownerId: string, slug: string) {
  const nest = find(db, slug)
  if (nest.ownerId !== ownerId) throw new NestError('forbidden')
  return nest
}

export function updateNest(db: Db, ownerId: string, slug: string, input: Omit<NestInput, 'slug'>, now: number = Date.now()): void {
  db.transaction((tx) => {
    const nest = owned(tx, ownerId, slug)
    const data = clean(tx, { ...input, slug: slug.trim().toLowerCase() })
    tx.run('UPDATE nests SET name = ?, description = ?, visibility = ?, region_id = ? WHERE id = ?', data.name, data.description, data.visibility, data.regionId, nest.id)
    tx.run('UPDATE conversations SET title = ? WHERE nest_id = ?', data.name, nest.id)
    if (data.visibility !== 'public') return
    const waiting = tx.all<{ userId: string }>("SELECT user_id AS userId FROM nest_members WHERE nest_id = ? AND status = 'pending'", nest.id)
    tx.run("UPDATE nest_members SET status = 'active' WHERE nest_id = ? AND status = 'pending'", nest.id)
    for (const row of waiting) syncChat(tx, nest.id, row.userId, 'member', 'active', now)
  })
}

export function transferNest(db: Db, ownerId: string, slug: string, handle: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const nest = owned(tx, ownerId, slug)
    const targetId = idOf(tx, handle)
    const seat = seatOf(tx, nest.id, targetId)
    if (!seat || seat.status !== 'active' || targetId === ownerId) throw new NestError('not_found')
    tx.run('UPDATE nests SET owner_id = ? WHERE id = ?', targetId, nest.id)
    tx.run("UPDATE nest_members SET role = 'owner' WHERE nest_id = ? AND user_id = ?", nest.id, targetId)
    tx.run("UPDATE nest_members SET role = 'moderator' WHERE nest_id = ? AND user_id = ?", nest.id, ownerId)
    syncChat(tx, nest.id, targetId, 'owner', 'active', now)
    syncChat(tx, nest.id, ownerId, 'moderator', 'active', now)
  })
}

export function deleteNest(db: Db, ownerId: string, slug: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const nest = owned(tx, ownerId, slug)
    tx.run('UPDATE nests SET deleted_at = ? WHERE id = ?', now, nest.id)
    tx.run('DELETE FROM conversations WHERE nest_id = ?', nest.id)
  })
}

export function addRule(db: Db, ownerId: string, slug: string, rawTitle: string, rawBody: string): void {
  const title = rawTitle.normalize('NFC').replace(/\s+/g, ' ').trim()
  const body = rawBody.normalize('NFC').trim()
  if (size(title) < 1 || size(title) > 80 || size(body) > 500 || /\p{C}/u.test(title)) throw new NestError('rule_invalid')
  db.transaction((tx) => {
    const nest = owned(tx, ownerId, slug)
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM nest_rules WHERE nest_id = ?', nest.id)?.n ?? 0) >= 10) throw new NestError('too_many_rules')
    const position = tx.get<{ n: number }>('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM nest_rules WHERE nest_id = ?', nest.id)?.n ?? 1
    tx.run('INSERT INTO nest_rules (id, nest_id, position, title, body) VALUES (?, ?, ?, ?, ?)', newId(), nest.id, position, title, body)
  })
}

export function removeRule(db: Db, ownerId: string, slug: string, ruleId: string): void {
  const nest = owned(db, ownerId, slug)
  db.run('DELETE FROM nest_rules WHERE id = ? AND nest_id = ?', ruleId, nest.id)
}