import { normalizeName } from '../birds/profiles.ts'
import { getProfileSummary } from '../birds/repo.ts'
import type { Db } from '../db/database.ts'
import { audit } from '../runtime/audit.ts'
import { relation } from './graph.ts'
import type { Relation } from './graph.ts'
import { getPrivacy } from './privacy.ts'

export type ProfileErrorCode = 'name_invalid' | 'bio_invalid' | 'visibility_invalid'

export class ProfileError extends Error {
  readonly code: ProfileErrorCode

  constructor(code: ProfileErrorCode) {
    super(code)
    this.name = 'ProfileError'
    this.code = code
  }
}

export type ProfilePage = {
  userId: string
  handle: string
  name: string
  species: string
  visibility: string
  access: 'full' | 'limited'
  isMe: boolean
  bio: string | null
  counts: { followers: number; following: number } | null
  relation: Relation | null
}

export function openProfile(db: Db, viewerId: string | null, handle: string, locale: string, now: number = Date.now()): ProfilePage | null {
  const owner = db.get<{ userId: string; visibility: string; bio: string }>(
    `SELECT p.user_id AS userId, p.visibility, p.bio FROM profiles p JOIN users u ON u.id = p.user_id
     WHERE p.handle = ? AND u.status IN ('active', 'suspended')`,
    handle.toLowerCase()
  )
  if (!owner) return null
  const summary = getProfileSummary(db, owner.userId, locale)
  if (!summary) return null

  const isMe = viewerId === owner.userId
  const rel = viewerId !== null && !isMe ? relation(db, viewerId, owner.userId, now) : null
  if (rel?.blockedBy) return null

  const full = isMe || owner.visibility === 'public' || (owner.visibility === 'flock' && rel?.following === true)
  const privacy = getPrivacy(db, owner.userId)
  const mayShow = (setting: string): boolean => full && (isMe || setting === 'everyone' || (setting === 'flock' && rel?.following === true))

  const count = (column: 'followee_id' | 'follower_id'): number =>
    db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM follows WHERE ${column} = ? AND status = 'accepted'`, owner.userId)?.n ?? 0

  return {
    userId: owner.userId,
    handle: summary.handle,
    name: summary.displayName,
    species: summary.speciesName,
    visibility: owner.visibility,
    access: full ? 'full' : 'limited',
    isMe,
    bio: full ? owner.bio : null,
    counts: mayShow(privacy['show.flock']) ? { followers: count('followee_id'), following: count('follower_id') } : null,
    relation: rel
  }
}

export function updateProfile(
  db: Db,
  userId: string,
  input: { displayName: string; bio: string; visibility: string },
  now: number = Date.now()
): void {
  const name = normalizeName(input.displayName)
  if (name === null) throw new ProfileError('name_invalid')
  const bio = input.bio.normalize('NFC').replace(/\r\n/g, '\n').trim()
  if ([...bio].length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(bio)) throw new ProfileError('bio_invalid')
  if (!['public', 'flock', 'private'].includes(input.visibility)) throw new ProfileError('visibility_invalid')

  db.transaction((tx) => {
    tx.run('UPDATE profiles SET display_name = ?, bio = ?, visibility = ?, updated_at = ? WHERE user_id = ?', name, bio, input.visibility, now, userId)
    if (input.visibility === 'public' && getPrivacy(tx, userId)['follow.who'] !== 'approval') {
      tx.run("UPDATE follows SET status = 'accepted' WHERE followee_id = ? AND status = 'pending'", userId)
    }
    audit(tx, { actorId: userId, action: 'profile.update', data: { visibility: input.visibility } }, now)
  })
}