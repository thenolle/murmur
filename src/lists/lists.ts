import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { relation } from '../social/graph.ts'
import type { Person } from '../social/graph.ts'

export type ListErrorCode = 'name_invalid' | 'description_invalid' | 'visibility_invalid' | 'too_many' | 'full' | 'not_found' | 'unknown_user' | 'blocked'

export class ListError extends Error {
  readonly code: ListErrorCode

  constructor(code: ListErrorCode) {
    super(code)
    this.name = 'ListError'
    this.code = code
  }
}

export const listLimits = { lists: 20, members: 500 } as const

export type ListInput = { name: string; description: string; visibility: string }
export type ListSummary = { id: string; name: string; visibility: string; members: number }
export type ListPage = {
  id: string; name: string; description: string; visibility: string; isOwner: boolean
  owner: { handle: string; name: string }; members: Person[]
}

function clean(input: ListInput): ListInput {
  const name = input.name.normalize('NFC').replace(/\s+/g, ' ').trim()
  const description = input.description.normalize('NFC').replace(/\r\n/g, '\n').trim()
  if ([...name].length < 1 || [...name].length > 60 || /\p{C}/u.test(name)) throw new ListError('name_invalid')
  if ([...description].length > 300 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(description)) throw new ListError('description_invalid')
  if (input.visibility !== 'private' && input.visibility !== 'public') throw new ListError('visibility_invalid')
  return { name, description, visibility: input.visibility }
}

function owned(db: Db, ownerId: string, id: string): void {
  if (db.get('SELECT 1 AS found FROM lists WHERE id = ? AND owner_id = ?', id, ownerId) === null) throw new ListError('not_found')
}

export function createList(db: Db, ownerId: string, input: ListInput, now: number = Date.now()): string {
  const data = clean(input)
  return db.transaction((tx) => {
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM lists WHERE owner_id = ?', ownerId)?.n ?? 0) >= listLimits.lists) throw new ListError('too_many')
    const id = newId(now)
    tx.run('INSERT INTO lists (id, owner_id, name, description, visibility, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, ownerId, data.name, data.description, data.visibility, now)
    return id
  })
}

export function updateList(db: Db, ownerId: string, id: string, input: ListInput): void {
  const data = clean(input)
  owned(db, ownerId, id)
  db.run('UPDATE lists SET name = ?, description = ?, visibility = ? WHERE id = ?', data.name, data.description, data.visibility, id)
}

export function deleteList(db: Db, ownerId: string, id: string): void {
  owned(db, ownerId, id)
  db.run('DELETE FROM lists WHERE id = ?', id)
}

export function addMember(db: Db, ownerId: string, id: string, handle: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    owned(tx, ownerId, id)
    const target = tx.get<{ id: string }>(
      "SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.handle = ? AND u.status = 'active'",
      handle.trim().toLowerCase()
    )
    if (!target) throw new ListError('unknown_user')
    if (target.id !== ownerId) {
      const rel = relation(tx, ownerId, target.id, now)
      if (rel.blocked || rel.blockedBy) throw new ListError('blocked')
    }
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM list_members WHERE list_id = ?', id)?.n ?? 0) >= listLimits.members) throw new ListError('full')
    tx.run('INSERT INTO list_members (list_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', id, target.id, now)
  })
}

export function removeMember(db: Db, ownerId: string, id: string, handle: string): void {
  owned(db, ownerId, id)
  db.run('DELETE FROM list_members WHERE list_id = ? AND user_id = (SELECT user_id FROM profiles WHERE handle = ?)', id, handle.trim().toLowerCase())
}

export function myLists(db: Db, ownerId: string): ListSummary[] {
  return db.all<ListSummary>(
    `SELECT l.id, l.name, l.visibility, (SELECT COUNT(*) FROM list_members m WHERE m.list_id = l.id) AS members
     FROM lists l WHERE l.owner_id = ? ORDER BY l.created_at`,
    ownerId
  )
}

export function openList(db: Db, viewerId: string | null, id: string): ListPage | null {
  const row = db.get<{ id: string; name: string; description: string; visibility: string; ownerId: string; handle: string; ownerName: string }>(
    `SELECT l.id, l.name, l.description, l.visibility, l.owner_id AS ownerId, p.handle, p.display_name AS ownerName
     FROM lists l JOIN profiles p ON p.user_id = l.owner_id WHERE l.id = ?`,
    id
  )
  if (!row) return null
  const isOwner = viewerId === row.ownerId
  if (!isOwner && row.visibility !== 'public') return null
  if (!isOwner && viewerId !== null && relation(db, viewerId, row.ownerId).blockedBy) return null
  const members = db.all<Person>(
    `SELECT p.handle, p.display_name AS name FROM list_members m JOIN profiles p ON p.user_id = m.user_id JOIN users u ON u.id = m.user_id
     WHERE m.list_id = ? AND u.status = 'active' ORDER BY m.created_at LIMIT 500`,
    id
  )
  return { id: row.id, name: row.name, description: row.description, visibility: row.visibility, isOwner, owner: { handle: row.handle, name: row.ownerName }, members }
}