import { describe, expect, test } from 'bun:test'
import { birdIndex } from '../../src/birds/assign.ts'
import { BirdError, changeSpeciesOnce, completeOnboarding, normalizeName, rebirthBird } from '../../src/birds/profiles.ts'
import { getProfileSummary, userHash } from '../../src/birds/repo.ts'
import { newId } from '../../src/db/ids.ts'
import { seededDb, seedUser } from '../helpers/db.ts'

function setup() {
  const db = seededDb()
  const [a = '', b = ''] = db.all<{ id: string }>('SELECT id FROM species ORDER BY id LIMIT 2').map((row) => row.id)
  return { db, a, b, user: seedUser(db) }
}

const input = (speciesId: string, overrides: Record<string, string> = {}) => ({
  speciesId, name: 'Pip', handle: 'pip', locale: 'en', ...overrides
})

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof BirdError ? error.code : 'other'
  }
  return undefined
}

describe('onboarding', () => {
  test('creates the profile, activates the user and opens a wallet', () => {
    const { db, a, user } = setup()
    const hatched = completeOnboarding(db, user, input(a))
    const hash = userHash(db, user) ?? ''
    const roster = db.get<{ n: number }>('SELECT roster_size AS n FROM species WHERE id = ?', a)?.n ?? 1
    expect(hatched.index).toBe(birdIndex(hash, a, roster))
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', user)?.status).toBe('active')
    expect(db.get('SELECT 1 FROM wallets WHERE user_id = ?', user)).not.toBeNull()
    expect(getProfileSummary(db, user, 'en')?.handle).toBe('pip')
  })

  test('rejects bad input without changing anything', () => {
    const { db, a, user } = setup()
    expect(codeOf(() => completeOnboarding(db, user, input('nope')))).toBe('species_unknown')
    expect(codeOf(() => completeOnboarding(db, user, input(a, { name: '   ' })))).toBe('name_invalid')
    expect(codeOf(() => completeOnboarding(db, user, input(a, { handle: 'x' })))).toBe('handle_invalid')
    expect(codeOf(() => completeOnboarding(db, user, input(a, { handle: 'admin' })))).toBe('handle_reserved')
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', user)?.status).toBe('onboarding')
  })

  test('handles are unique and a bird hatches once', () => {
    const { db, a, user } = setup()
    completeOnboarding(db, user, input(a))
    expect(codeOf(() => completeOnboarding(db, user, input(a, { handle: 'other' })))).toBe('already_hatched')
    expect(codeOf(() => completeOnboarding(db, seedUser(db), input(a)))).toBe('handle_taken')
  })

  test('normalizes names', () => {
    expect(normalizeName('  Pip   the  Wren ')).toBe('Pip the Wren')
    expect(normalizeName('Éloïse')).toBe('Éloïse')
    expect(normalizeName('...')).toBeNull()
    expect(normalizeName('a'.repeat(41))).toBeNull()
  })
})

describe('species change and rebirth', () => {
  test('species can change exactly once and clears species-locked cosmetics', () => {
    const { db, a, b, user } = setup()
    completeOnboarding(db, user, input(a))
    db.run("INSERT INTO cosmetics (id, slot, name_key, species_id, created_at) VALUES ('c1', 'hat', 'x', ?, 1)", a)
    db.run("INSERT INTO avatar_loadouts (user_id, slot, cosmetic_id) VALUES (?, 'hat', 'c1')", user)

    expect(codeOf(() => changeSpeciesOnce(db, user, a))).toBe('species_unchanged')
    changeSpeciesOnce(db, user, b)
    expect(getProfileSummary(db, user, 'en')?.speciesId).toBe(b)
    expect(db.all('SELECT * FROM avatar_loadouts WHERE user_id = ?', user)).toHaveLength(0)
    expect(codeOf(() => changeSpeciesOnce(db, user, a))).toBe('species_already_changed')
  })

  test('rebirth gives a different individual of the same species', () => {
    const { db, a, user } = setup()
    const before = completeOnboarding(db, user, input(a))
    const after = rebirthBird(db, user)
    expect(after.index).not.toBe(before.index)
    const profile = getProfileSummary(db, user, 'en')
    expect(profile?.rebirths).toBe(1)
    expect(profile?.speciesId).toBe(a)
  })

  test('unhatched users cannot change or rebirth', () => {
    const { db, a, user } = setup()
    expect(codeOf(() => changeSpeciesOnce(db, user, a))).toBe('not_hatched')
    expect(codeOf(() => rebirthBird(db, newId() && user))).toBe('not_hatched')
  })
})