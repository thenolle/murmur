import { describe, expect, test } from 'bun:test'
import { getSpeciesDetail } from '../../src/birds/repo.ts'
import { inbox } from '../../src/notifications/inbox.ts'
import { ProposalError, proposalQueue, resolveProposal, submitProposal, voteOnProposal, withdrawProposal } from '../../src/species/proposals.ts'
import { searchSpecies, speciesPage } from '../../src/species/query.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

function world() {
  const db = seededDb()
  const [a, b, c, d] = ['alpha', 'bravo', 'charlie', 'delta'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string]
  db.run("UPDATE users SET role = 'moderator' WHERE id = ?", d)
  const species = db.get<{ id: string }>("SELECT id FROM species WHERE status = 'active' ORDER BY id LIMIT 1")?.id ?? ''
  return { db, a, b, c, d, species, staff: { id: d, role: 'moderator' } }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof ProposalError ? error.code : 'other'
  }
  return undefined
}

const correction = (field: string, value: string) => ({ kind: 'correction' as const, field, value })
const name = (value: string) => ({ kind: 'name' as const, name: value })

describe('submitting', () => {
  test('validates each kind, rejects duplicates and caps open suggestions', () => {
    const { db, a, species } = world()
    expect(codeOf(() => submitProposal(db, a, 'nope', name('Pip')))).toBe('unknown_species')
    expect(codeOf(() => submitProposal(db, a, species, correction('colour', 'red')))).toBe('bad_field')
    expect(codeOf(() => submitProposal(db, a, species, correction('diet', 'Seeds!')))).toBe('bad_value')
    expect(codeOf(() => submitProposal(db, a, species, correction('family', 'lowercase')))).toBe('bad_value')
    expect(codeOf(() => submitProposal(db, a, species, correction('habitats', 'forest, a')))).toBe('bad_value')
    expect(codeOf(() => submitProposal(db, a, species, name('x')))).toBe('bad_value')
    expect(codeOf(() => submitProposal(db, a, species, { kind: 'translation', locale: 'xx', commonName: 'Oiseau', description: '' }))).toBe('bad_value')

    const existing = db.get<{ name: string }>('SELECT name FROM bird_names WHERE species_id = ? LIMIT 1', species)?.name ?? ''
    expect(codeOf(() => submitProposal(db, a, species, name(existing.toUpperCase())))).toBe('duplicate')

    submitProposal(db, a, species, name('Zephyrine'))
    expect(codeOf(() => submitProposal(db, a, species, name('Zephyrine')))).toBe('duplicate')
    for (const value of ['Aaron', 'Bella', 'Cosmo', 'Daphne']) submitProposal(db, a, species, name(value))
    expect(codeOf(() => submitProposal(db, a, species, name('Eleanor')))).toBe('too_many')
  })
})

describe('voting and withdrawing', () => {
  test('one vote each, changeable, never on your own suggestion', () => {
    const { db, a, b, c, species } = world()
    const id = submitProposal(db, a, species, name('Zephyrine'))
    expect(codeOf(() => voteOnProposal(db, a, id, 1))).toBe('own_proposal')
    expect(codeOf(() => voteOnProposal(db, b, id, 5))).toBe('bad_value')
    voteOnProposal(db, b, id, 1)
    voteOnProposal(db, c, id, 1)
    voteOnProposal(db, c, id, -1)
    expect(proposalQueue(db, b, species).open[0]).toMatchObject({ score: 0, mine: 1 })
    voteOnProposal(db, c, id, 0)
    expect(proposalQueue(db, null, null).open[0]?.score).toBe(1)

    expect(codeOf(() => withdrawProposal(db, b, id))).toBe('forbidden')
    withdrawProposal(db, a, id)
    expect(proposalQueue(db, a, null).open).toEqual([])
    expect(codeOf(() => voteOnProposal(db, b, id, 1))).toBe('closed')
  })
})

describe('deciding', () => {
  test('only staff decide, accepting applies the change and notifies', () => {
    const { db, a, b, species, staff } = world()
    const diet = submitProposal(db, a, species, correction('diet', 'Nectar'))
    const habitats = submitProposal(db, a, species, correction('habitats', 'Wetland, forest'))
    const family = submitProposal(db, a, species, correction('family', 'Testidae'))
    const bird = submitProposal(db, a, species, name('Zephyrine'))
    const french = submitProposal(db, a, species, { kind: 'translation', locale: 'fr', commonName: 'Oiseau test', description: 'Un oiseau.' })

    expect(codeOf(() => resolveProposal(db, { id: b, role: 'user' }, diet, true, ''))).toBe('forbidden')
    for (const id of [diet, habitats, family, bird, french]) resolveProposal(db, staff, id, true, ' ok ')

    expect(getSpeciesDetail(db, species, 'en')).toMatchObject({ diet: 'nectar', habitats: ['wetland', 'forest'], family: 'Testidae' })
    expect(db.get('SELECT 1 AS found FROM bird_names WHERE species_id = ? AND name = ?', species, 'Zephyrine')).not.toBeNull()
    expect(getSpeciesDetail(db, species, 'fr')?.name).toBe('Oiseau test')
    expect(inbox(db, a, null).items.filter((item) => item.kind === 'proposal.accepted')).toHaveLength(5)
    expect(codeOf(() => resolveProposal(db, staff, diet, true, ''))).toBe('closed')
    expect(proposalQueue(db, null, species).decided[0]).toMatchObject({ status: 'accepted', note: 'ok' })
  })

  test('rejecting changes nothing', () => {
    const { db, a, species, staff } = world()
    const before = getSpeciesDetail(db, species, 'en')
    const id = submitProposal(db, a, species, correction('migration', 'nomadic'))
    resolveProposal(db, staff, id, false, 'not quite')
    expect(getSpeciesDetail(db, species, 'en')?.migration).toBe(before?.migration)
    expect(inbox(db, a, null).items.some((item) => item.kind === 'proposal.rejected')).toBe(true)
  })
})

describe('encyclopedia', () => {
  test('searches by text and region, pages, and counts birds', () => {
    const { db, a, species } = world()
    const all = searchSpecies(db, 'en', { q: '', region: null }, 0, 5)
    expect(all.items).toHaveLength(5)
    expect(all.more).toBe(true)
    const first = all.items[0]
    expect(first).toBeDefined()
    if (!first) throw new Error('Expected a species result')
    expect(searchSpecies(db, 'en', { q: first.name.slice(0, 4), region: null }, 0).items.map((item) => item.id)).toContain(first.id)
    expect(searchSpecies(db, 'en', { q: '%', region: null }, 0).items).toEqual([])
    expect(searchSpecies(db, 'en', { q: '', region: 'palearctic' }, 0, 5).items.length).toBeGreaterThan(0)

    const mine = db.get<{ id: string }>('SELECT species_id AS id FROM profiles WHERE user_id = ?', a)?.id ?? species
    expect(speciesPage(db, a, mine, 'en')).toMatchObject({ mine: true })
    expect(speciesPage(db, a, mine, 'en')?.birds).toBeGreaterThan(0)
    expect(speciesPage(db, null, 'nope', 'en')).toBeNull()
  })
})