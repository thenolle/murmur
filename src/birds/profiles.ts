import type { Db } from '../db/database.ts'
import { audit } from '../runtime/audit.ts'
import { birdIndex, individualFor } from './assign.ts'
import type { Individual } from './assign.ts'
import { checkHandle, handleTaken } from './handles.ts'
import { evaluateUnlocks } from '../avatars/unlocks.ts'

export type BirdErrorCode =
  | 'species_unknown'
  | 'name_invalid'
  | 'handle_invalid'
  | 'handle_reserved'
  | 'handle_taken'
  | 'already_hatched'
  | 'not_hatched'
  | 'species_already_changed'
  | 'species_unchanged'

export class BirdError extends Error {
  readonly code: BirdErrorCode

  constructor(code: BirdErrorCode) {
    super(code)
    this.name = 'BirdError'
    this.code = code
  }
}

export function normalizeName(raw: string): string | null {
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim()
  const length = [...name].length
  if (length < 1 || length > 40) return null
  if (/\p{C}/u.test(name)) return null
  if (!/[\p{L}\p{N}]/u.test(name)) return null
  return name
}

export interface HatchInput {
  readonly speciesId: string
  readonly name: string
  readonly handle: string
  readonly locale: string
}

export interface Hatched {
  readonly handle: string
  readonly displayName: string
  readonly speciesId: string
  readonly index: number
  readonly individual: Individual
}

export function completeOnboarding(db: Db, userId: string, input: HatchInput, now: number = Date.now()): Hatched {
  const displayName = normalizeName(input.name)
  const handle = input.handle.trim().toLowerCase()

  return db.transaction((tx) => {
    const user = tx.get<{ hash: string; status: string }>('SELECT google_sub_hash AS hash, status FROM users WHERE id = ?', userId)
    if (!user || user.status !== 'onboarding') throw new BirdError('already_hatched')

    const species = tx.get<{ rosterSize: number }>(
      "SELECT roster_size AS rosterSize FROM species WHERE id = ? AND status = 'active'",
      input.speciesId
    )
    if (!species) throw new BirdError('species_unknown')
    if (displayName === null) throw new BirdError('name_invalid')
    const problem = checkHandle(handle)
    if (problem) throw new BirdError(problem)
    if (handleTaken(tx, handle)) throw new BirdError('handle_taken')

    const index = birdIndex(user.hash, input.speciesId, species.rosterSize, 0)
    const individual = individualFor(input.speciesId, index)
    try {
      tx.run(
        `INSERT INTO profiles (user_id, handle, display_name, species_id, bird_index, bird_seed, locale, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        userId, handle, displayName, input.speciesId, index, individual.seed, input.locale, now, now
      )
    } catch {
      throw new BirdError('handle_taken')
    }
    tx.run("UPDATE users SET status = 'active' WHERE id = ?", userId)
    tx.run('INSERT INTO wallets (user_id, balance, lifetime_earned, updated_at) VALUES (?, 0, 0, ?) ON CONFLICT DO NOTHING', userId, now)
    evaluateUnlocks(tx, userId, now)
    audit(tx, { actorId: userId, action: 'bird.hatch', targetType: 'user', targetId: userId, data: { species: input.speciesId, index } }, now)
    return { handle, displayName, speciesId: input.speciesId, index, individual }
  })
}

interface ProfileRow {
  speciesId: string
  changed: number
  rebirths: number
  hash: string
}

function profileRow(db: Db, userId: string): ProfileRow {
  const row = db.get<ProfileRow>(
    `SELECT p.species_id AS speciesId, p.species_changed AS changed, p.rebirth_count AS rebirths, u.google_sub_hash AS hash
     FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ?`,
    userId
  )
  if (!row) throw new BirdError('not_hatched')
  return row
}

function rosterOf(db: Db, speciesId: string): number {
  const species = db.get<{ rosterSize: number }>(
    "SELECT roster_size AS rosterSize FROM species WHERE id = ? AND status = 'active'",
    speciesId
  )
  if (!species) throw new BirdError('species_unknown')
  return species.rosterSize
}

export function changeSpeciesOnce(db: Db, userId: string, speciesId: string, now: number = Date.now()): Hatched {
  return db.transaction((tx) => {
    const profile = profileRow(tx, userId)
    if (profile.changed === 1) throw new BirdError('species_already_changed')
    if (profile.speciesId === speciesId) throw new BirdError('species_unchanged')
    const index = birdIndex(profile.hash, speciesId, rosterOf(tx, speciesId), profile.rebirths)
    const individual = individualFor(speciesId, index)
    tx.run(
      'UPDATE profiles SET species_id = ?, bird_index = ?, bird_seed = ?, species_changed = 1, updated_at = ? WHERE user_id = ?',
      speciesId, index, individual.seed, now, userId
    )
    tx.run(
      `DELETE FROM avatar_loadouts WHERE user_id = ? AND cosmetic_id IN
         (SELECT id FROM cosmetics WHERE species_id IS NOT NULL AND species_id != ?)`,
      userId, speciesId
    )
    audit(tx, { actorId: userId, action: 'bird.change_species', data: { from: profile.speciesId, to: speciesId } }, now)
    const row = tx.get<{ handle: string; name: string }>('SELECT handle, display_name AS name FROM profiles WHERE user_id = ?', userId)
    return { handle: row?.handle ?? '', displayName: row?.name ?? '', speciesId, index, individual }
  })
}

export function rebirthBird(db: Db, userId: string, now: number = Date.now()): Individual {
  return db.transaction((tx) => {
    const profile = profileRow(tx, userId)
    const generation = profile.rebirths + 1
    const index = birdIndex(profile.hash, profile.speciesId, rosterOf(tx, profile.speciesId), generation)
    const individual = individualFor(profile.speciesId, index)
    tx.run(
      'UPDATE profiles SET bird_index = ?, bird_seed = ?, rebirth_count = ?, updated_at = ? WHERE user_id = ?',
      index, individual.seed, generation, now, userId
    )
    audit(tx, { actorId: userId, action: 'bird.rebirth', data: { generation, index } }, now)
    return individual
  })
}