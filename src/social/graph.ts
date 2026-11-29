import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { audit } from '../runtime/audit.ts'
import { getPrivacy } from './privacy.ts'

export type GraphErrorCode = 'self' | 'unknown_user' | 'blocked' | 'closed' | 'no_request' | 'word_invalid'

export class GraphError extends Error {
  readonly code: GraphErrorCode

  constructor(code: GraphErrorCode) {
    super(code)
    this.name = 'GraphError'
    this.code = code
  }
}

export type Relation = {
  following: boolean
  pending: boolean
  followedBy: boolean
  blocked: boolean
  blockedBy: boolean
  muted: boolean
  close: boolean
}

export type Person = { handle: string; name: string }

export function relation(db: Db, viewerId: string, otherId: string, now: number = Date.now()): Relation {
  const row = db.get<Record<keyof Relation, number>>(
    `SELECT
       EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ? AND status = 'accepted') AS following,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ? AND status = 'pending') AS pending,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ? AND status = 'accepted') AS followedBy,
       EXISTS (SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?) AS blocked,
       EXISTS (SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?) AS blockedBy,
       EXISTS (SELECT 1 FROM mutes WHERE user_id = ? AND muted_id = ? AND (expires_at IS NULL OR expires_at > ?)) AS muted,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ? AND close = 1) AS close`,
    viewerId, otherId,
    viewerId, otherId,
    otherId, viewerId,
    viewerId, otherId,
    otherId, viewerId,
    viewerId, otherId, now,
    otherId, viewerId
  )
  return {
    following: row?.following === 1,
    pending: row?.pending === 1,
    followedBy: row?.followedBy === 1,
    blocked: row?.blocked === 1,
    blockedBy: row?.blockedBy === 1,
    muted: row?.muted === 1,
    close: row?.close === 1
  }
}

export function userIdOfHandle(db: Db, handle: string): string {
  const row = db.get<{ id: string }>('SELECT user_id AS id FROM profiles WHERE handle = ?', handle.trim().toLowerCase())
  if (!row) throw new GraphError('unknown_user')
  return row.id
}

function hatched(db: Db, userId: string): boolean {
  return db.get("SELECT 1 AS found FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status IN ('active', 'suspended')", userId) !== null
}

export function notify(
  db: Db, userId: string, kind: string, actorId: string, now: number,
  ref: { type: string; id: string } = { type: 'user', id: actorId }
): void {
  db.run(
    'INSERT INTO notifications (id, user_id, kind, actor_id, ref_type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    newId(now), userId, kind, actorId, ref.type, ref.id, now
  )
}

export function followUser(db: Db, followerId: string, followeeId: string, now: number = Date.now()): 'following' | 'pending' {
  if (followerId === followeeId) throw new GraphError('self')
  return db.transaction((tx) => {
    const target = tx.get<{ visibility: string }>(
      "SELECT p.visibility FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status = 'active'",
      followeeId
    )
    if (!target || !hatched(tx, followerId)) throw new GraphError('unknown_user')
    const current = relation(tx, followerId, followeeId, now)
    if (current.blocked || current.blockedBy) throw new GraphError('blocked')
    if (current.following) return 'following'
    if (current.pending) return 'pending'
    if (target.visibility === 'private') throw new GraphError('closed')

    const approval = target.visibility === 'flock' || getPrivacy(tx, followeeId)['follow.who'] === 'approval'
    tx.run(
      'INSERT INTO follows (follower_id, followee_id, status, close, created_at) VALUES (?, ?, ?, 0, ?)',
      followerId, followeeId, approval ? 'pending' : 'accepted', now
    )
    notify(tx, followeeId, approval ? 'follow.request' : 'follow.new', followerId, now)
    return approval ? 'pending' : 'following'
  })
}

export function unfollowUser(db: Db, followerId: string, followeeId: string): void {
  db.run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', followerId, followeeId)
}

export function removeFollower(db: Db, ownerId: string, followerId: string): void {
  db.run('DELETE FROM follows WHERE followee_id = ? AND follower_id = ?', ownerId, followerId)
}

export function respondToRequest(db: Db, ownerId: string, followerId: string, accept: boolean, now: number = Date.now()): void {
  const changes = accept
    ? db.run("UPDATE follows SET status = 'accepted' WHERE followee_id = ? AND follower_id = ? AND status = 'pending'", ownerId, followerId).changes
    : db.run("DELETE FROM follows WHERE followee_id = ? AND follower_id = ? AND status = 'pending'", ownerId, followerId).changes
  if (changes === 0) throw new GraphError('no_request')
  if (accept) notify(db, followerId, 'follow.accepted', ownerId, now)
}

export function setClose(db: Db, ownerId: string, followerId: string, close: boolean): void {
  const changes = db.run("UPDATE follows SET close = ? WHERE followee_id = ? AND follower_id = ? AND status = 'accepted'", close ? 1 : 0, ownerId, followerId).changes
  if (changes === 0) throw new GraphError('no_request')
}

export function blockUser(db: Db, blockerId: string, targetId: string, now: number = Date.now()): void {
  if (blockerId === targetId) throw new GraphError('self')
  db.transaction((tx) => {
    if (!hatched(tx, targetId)) throw new GraphError('unknown_user')
    tx.run('INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', blockerId, targetId, now)
    tx.run('DELETE FROM follows WHERE (follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)', blockerId, targetId, targetId, blockerId)
    tx.run('DELETE FROM mutes WHERE user_id = ? AND muted_id = ?', blockerId, targetId)
    audit(tx, { actorId: blockerId, action: 'social.block', targetType: 'user', targetId }, now)
  })
}

export function unblockUser(db: Db, blockerId: string, targetId: string): void {
  db.run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', blockerId, targetId)
}

export function muteUser(db: Db, userId: string, targetId: string, expiresAt: number | null, now: number = Date.now()): void {
  if (userId === targetId) throw new GraphError('self')
  if (!hatched(db, targetId)) throw new GraphError('unknown_user')
  db.run(
    `INSERT INTO mutes (user_id, muted_id, expires_at, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, muted_id) DO UPDATE SET expires_at = excluded.expires_at`,
    userId, targetId, expiresAt, now
  )
}

export function unmuteUser(db: Db, userId: string, targetId: string): void {
  db.run('DELETE FROM mutes WHERE user_id = ? AND muted_id = ?', userId, targetId)
}

export function addMutedWord(db: Db, userId: string, rawPhrase: string, wholeWord: boolean, now: number = Date.now()): void {
  const phrase = rawPhrase.normalize('NFC').replace(/\s+/g, ' ').trim()
  const length = [...phrase].length
  if (length < 1 || length > 80 || /\p{C}/u.test(phrase)) throw new GraphError('word_invalid')
  db.run(
    'INSERT INTO muted_words (id, user_id, phrase, whole_word, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
    newId(now), userId, phrase, wholeWord ? 1 : 0, now
  )
}

export function removeMutedWord(db: Db, userId: string, id: string): void {
  db.run('DELETE FROM muted_words WHERE id = ? AND user_id = ?', id, userId)
}

const peopleSql = {
  requests: "SELECT p.handle, p.display_name AS name FROM follows f JOIN profiles p ON p.user_id = f.follower_id WHERE f.followee_id = ? AND f.status = 'pending' ORDER BY f.created_at",
  blocked: 'SELECT p.handle, p.display_name AS name FROM blocks b JOIN profiles p ON p.user_id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at',
  muted: 'SELECT p.handle, p.display_name AS name FROM mutes m JOIN profiles p ON p.user_id = m.muted_id WHERE m.user_id = ? ORDER BY m.created_at'
} as const

export function listPeople(db: Db, userId: string, kind: keyof typeof peopleSql): Person[] {
  return db.all<Person>(peopleSql[kind], userId)
}

export function listMutedWords(db: Db, userId: string): { id: string; phrase: string; wholeWord: boolean }[] {
  return db
    .all<{ id: string; phrase: string; whole: number }>('SELECT id, phrase, whole_word AS whole FROM muted_words WHERE user_id = ? ORDER BY created_at', userId)
    .map((row) => ({ id: row.id, phrase: row.phrase, wholeWord: row.whole === 1 }))
}

export function allowedBy(db: Db, actorId: string, ownerId: string, setting: 'reply.who' | 'quote.who' | 'mention.who' | 'dm.who'): boolean {
  if (actorId === ownerId) return true
  const rel = relation(db, actorId, ownerId)
  if (rel.blocked || rel.blockedBy) return false
  const value = getPrivacy(db, ownerId)[setting]
  return value === 'everyone' || (value === 'flock' && rel.following)
}