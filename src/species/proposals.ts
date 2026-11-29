import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { notify } from '../notifications/notify.ts'
import { size } from '../posts/text.ts'
import { locales } from '../shared/locales.ts'

export type ProposalErrorCode =
  | 'unknown_species' | 'bad_field' | 'bad_value' | 'too_many' | 'not_found' | 'forbidden' | 'own_proposal'
  | 'closed' | 'duplicate' | 'not_hatched'

export class ProposalError extends Error {
  readonly code: ProposalErrorCode

  constructor(code: ProposalErrorCode) {
    super(code)
    this.name = 'ProposalError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  unknown_species: 'That species could not be found.',
  bad_field: 'You can suggest changes to diet, migration, habitats or family.',
  bad_value: 'That value is not valid. Use lowercase words for diet, migration and habitats, and a capitalised family name.',
  too_many: 'You can have 5 open suggestions at a time.',
  not_found: 'That suggestion could not be found.',
  forbidden: 'You cannot do that.',
  own_proposal: 'You cannot vote on your own suggestion.',
  closed: 'This suggestion is already decided.',
  duplicate: 'That suggestion already exists.',
  not_hatched: 'Hatch your bird first.'
}

export const proposalText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))

export type ProposalInput =
  | { kind: 'correction'; field: string; value: string }
  | { kind: 'name'; name: string }
  | { kind: 'translation'; locale: string; commonName: string; description: string }

export type ProposalView = {
  id: string; kind: string; speciesId: string; speciesName: string; author: string | null; text: string
  score: number; mine: number; status: string; note: string | null; createdAt: number; canWithdraw: boolean
}

const word = /^[a-z][a-z -]{1,28}[a-z]$/
const fields = ['diet', 'migration', 'habitats', 'family']
const tidy = (raw: string): string => raw.normalize('NFC').replace(/\s+/g, ' ').trim()

function payloadOf(input: ProposalInput): Record<string, unknown> {
  if (input.kind === 'correction') {
    if (!fields.includes(input.field)) throw new ProposalError('bad_field')
    const value = tidy(input.value)
    if (input.field === 'family') {
      if (!/^[A-Z][a-z]{3,40}$/.test(value)) throw new ProposalError('bad_value')
      return { field: input.field, value }
    }
    if (input.field === 'habitats') {
      const list = [...new Set(value.toLowerCase().split(/\s*,\s*/))]
      if (list.length < 1 || list.length > 6 || !list.every((item) => word.test(item))) throw new ProposalError('bad_value')
      return { field: input.field, value: list }
    }
    if (!word.test(value.toLowerCase())) throw new ProposalError('bad_value')
    return { field: input.field, value: value.toLowerCase() }
  }
  if (input.kind === 'name') {
    const name = tidy(input.name)
    if (!/^[\p{L}][\p{L}' -]{0,38}[\p{L}]$/u.test(name)) throw new ProposalError('bad_value')
    return { name }
  }
  const commonName = tidy(input.commonName)
  const description = input.description.normalize('NFC').trim()
  if (!(locales as readonly string[]).includes(input.locale)) throw new ProposalError('bad_value')
  if (size(commonName) < 1 || size(commonName) > 80 || /\p{C}/u.test(commonName) || size(description) > 1000) throw new ProposalError('bad_value')
  return { locale: input.locale, commonName, description }
}

export function submitProposal(db: Db, authorId: string, speciesId: string, input: ProposalInput, now: number = Date.now()): string {
  const payload = payloadOf(input)
  const json = JSON.stringify(payload)
  return db.transaction((tx) => {
    if (tx.get("SELECT 1 AS found FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status = 'active'", authorId) === null) throw new ProposalError('not_hatched')
    if (tx.get("SELECT 1 AS found FROM species WHERE id = ? AND status = 'active'", speciesId) === null) throw new ProposalError('unknown_species')
    if ((tx.get<{ n: number }>("SELECT COUNT(*) AS n FROM species_proposals WHERE author_id = ? AND status = 'open'", authorId)?.n ?? 0) >= 5) throw new ProposalError('too_many')
    if (tx.get("SELECT 1 AS found FROM species_proposals WHERE species_id = ? AND kind = ? AND payload = ? AND status = 'open'", speciesId, input.kind, json) !== null) throw new ProposalError('duplicate')
    if (input.kind === 'name' && tx.get('SELECT 1 AS found FROM bird_names WHERE species_id = ? AND name = ? COLLATE NOCASE', speciesId, payload.name as string) !== null) throw new ProposalError('duplicate')
    const id = newId(now)
    tx.run('INSERT INTO species_proposals (id, kind, species_id, author_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, input.kind, speciesId, authorId, json, now)
    return id
  })
}

function openProposal(db: Db, id: string): { speciesId: string; authorId: string; kind: string; payload: string } {
  const row = db.get<{ speciesId: string; authorId: string; kind: string; payload: string; status: string }>(
    'SELECT species_id AS speciesId, author_id AS authorId, kind, payload, status FROM species_proposals WHERE id = ?', id
  )
  if (!row) throw new ProposalError('not_found')
  if (row.status !== 'open') throw new ProposalError('closed')
  return row
}

export function withdrawProposal(db: Db, userId: string, id: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    if (openProposal(tx, id).authorId !== userId) throw new ProposalError('forbidden')
    tx.run("UPDATE species_proposals SET status = 'withdrawn', resolved_at = ? WHERE id = ?", now, id)
  })
}

export function voteOnProposal(db: Db, userId: string, id: string, value: number, now: number = Date.now()): void {
  if (value !== -1 && value !== 0 && value !== 1) throw new ProposalError('bad_value')
  db.transaction((tx) => {
    if (openProposal(tx, id).authorId === userId) throw new ProposalError('own_proposal')
    if (value === 0) {
      tx.run('DELETE FROM species_proposal_votes WHERE proposal_id = ? AND user_id = ?', id, userId)
      return
    }
    tx.run(
      `INSERT INTO species_proposal_votes (proposal_id, user_id, vote, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(proposal_id, user_id) DO UPDATE SET vote = excluded.vote, created_at = excluded.created_at`,
      id, userId, value, now
    )
  })
}

function apply(tx: Db, row: { speciesId: string; kind: string; payload: string }, now: number): void {
  const data = JSON.parse(row.payload) as { field?: string; value?: unknown; name?: string; locale?: string; commonName?: string; description?: string }
  if (row.kind === 'correction') {
    if (data.field === 'family') tx.run('UPDATE species SET family = ?, updated_at = ? WHERE id = ?', data.value as string, now, row.speciesId)
    else if (data.field === 'habitats') tx.run("UPDATE species SET data = json_set(data, '$.habitats', json(?)), updated_at = ? WHERE id = ?", JSON.stringify(data.value), now, row.speciesId)
    else tx.run("UPDATE species SET data = json_set(data, '$.' || ?, ?), updated_at = ? WHERE id = ?", data.field as string, data.value as string, now, row.speciesId)
    return
  }
  if (row.kind === 'name') {
    if (tx.run('INSERT INTO bird_names (species_id, name) VALUES (?, ?) ON CONFLICT DO NOTHING', row.speciesId, data.name as string).changes === 0) throw new ProposalError('duplicate')
    return
  }
  tx.run(
    `INSERT INTO species_translations (species_id, locale, common_name, description) VALUES (?, ?, ?, ?)
     ON CONFLICT(species_id, locale) DO UPDATE SET common_name = excluded.common_name, description = excluded.description`,
    row.speciesId, data.locale as string, data.commonName as string, data.description ?? ''
  )
}

export function resolveProposal(db: Db, reviewer: { id: string; role: string }, id: string, accept: boolean, rawNote: string, now: number = Date.now()): void {
  if (reviewer.role !== 'moderator' && reviewer.role !== 'admin') throw new ProposalError('forbidden')
  const note = rawNote.trim()
  if (size(note) > 300) throw new ProposalError('bad_value')
  db.transaction((tx) => {
    const row = openProposal(tx, id)
    if (accept) apply(tx, row, now)
    tx.run('UPDATE species_proposals SET status = ?, reviewer_id = ?, review_note = ?, resolved_at = ? WHERE id = ?', accept ? 'accepted' : 'rejected', reviewer.id, note === '' ? null : note, now, id)
    notify(tx, row.authorId, accept ? 'proposal.accepted' : 'proposal.rejected', reviewer.id, now, { type: 'proposal', id })
  })
}

function describe(kind: string, payload: string): string {
  const data = JSON.parse(payload) as { field?: string; value?: unknown; name?: string; locale?: string; commonName?: string }
  if (kind === 'name') return `Add the bird name "${data.name}"`
  if (kind === 'translation') return `Name in ${data.locale}: "${data.commonName}"`
  return `Set ${data.field} to "${Array.isArray(data.value) ? data.value.join(', ') : String(data.value)}"`
}

export function proposalQueue(db: Db, viewerId: string | null, speciesId: string | null): { open: ProposalView[]; decided: ProposalView[] } {
  const select = `SELECT sp.id, sp.kind, sp.species_id AS speciesId, COALESCE(t.common_name, sp.species_id) AS speciesName, p.handle AS author,
      sp.payload, sp.status, sp.review_note AS note, sp.created_at AS createdAt, sp.author_id AS authorId,
      COALESCE((SELECT SUM(vote) FROM species_proposal_votes v WHERE v.proposal_id = sp.id), 0) AS score,
      COALESCE((SELECT vote FROM species_proposal_votes v WHERE v.proposal_id = sp.id AND v.user_id = ?), 0) AS mine
    FROM species_proposals sp LEFT JOIN profiles p ON p.user_id = sp.author_id
    LEFT JOIN species_translations t ON t.species_id = sp.species_id AND t.locale = 'en'
    WHERE (? IS NULL OR sp.species_id = ?)`
  type Row = Omit<ProposalView, 'text' | 'canWithdraw'> & { payload: string; authorId: string }
  const view = (row: Row): ProposalView => ({
    id: row.id, kind: row.kind, speciesId: row.speciesId, speciesName: row.speciesName, author: row.author, text: describe(row.kind, row.payload),
    score: row.score, mine: row.mine, status: row.status, note: row.note, createdAt: row.createdAt, canWithdraw: row.status === 'open' && row.authorId === viewerId
  })
  const me = viewerId ?? ''
  return {
    open: db.all<Row>(`${select} AND sp.status = 'open' ORDER BY score DESC, sp.created_at LIMIT 100`, me, speciesId, speciesId).map(view),
    decided: db.all<Row>(`${select} AND sp.status IN ('accepted', 'rejected') ORDER BY sp.resolved_at DESC LIMIT 20`, me, speciesId, speciesId).map(view)
  }
}