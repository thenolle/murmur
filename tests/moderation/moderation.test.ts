import { describe, expect, test } from 'bun:test'
import { createSession, findSession } from '../../src/auth/sessions.ts'
import { createEvent } from '../../src/events/service.ts'
import { eventById } from '../../src/events/query.ts'
import { createAppeal, myActions, resolveAppeal } from '../../src/moderation/appeals.ts'
import { expireSanctions, handleReport, restoreAction, sanction, setRole, strikePoints } from '../../src/moderation/actions.ts'
import { ModerationError } from '../../src/moderation/errors.ts'
import { recentAudit } from '../../src/moderation/query.ts'
import { createReport, reportQueue } from '../../src/moderation/reports.ts'
import { openNest } from '../../src/nests/query.ts'
import { createNest } from '../../src/nests/service.ts'
import { createPost } from '../../src/posts/create.ts'
import { getVisible } from '../../src/posts/query.ts'
import { AppError } from '../../src/runtime/errors.ts'
import { submitProposal } from '../../src/species/proposals.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const NOW = Date.UTC(2026, 10, 29, 12)
const HOUR = 3_600_000
const DAY = 86_400_000

function world() {
  const db = seededDb()
  const [a, b, c, d, e] = ['alpha', 'bravo', 'charlie', 'delta', 'echo'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string, string]
  db.run("UPDATE users SET role = 'moderator' WHERE id IN (?, ?)", c, d)
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", e)
  return { db, a, b, c, d, e, mod: { id: d, role: 'moderator' }, mod2: { id: c, role: 'moderator' }, admin: { id: e, role: 'admin' } }
}

const chirp = (body: string) => ({
  kind: 'chirp' as const, body, title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: []
})
const warn = { action: 'warn', amount: 0, reason: 'Be kind' }

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof ModerationError ? error.code : 'other'
  }
  return undefined
}

describe('reports', () => {
  test('validate targets, reasons and duplicates, and group by target', () => {
    const { db, a, b, e } = world()
    const post = createPost(db, a, chirp('rude words'), NOW)
    expect(codeOf(() => createReport(db, a, 'post', post, 'spam', '', NOW))).toBe('unknown_target')
    expect(codeOf(() => createReport(db, b, 'post', post, 'mean', '', NOW))).toBe('bad_reason')
    expect(codeOf(() => createReport(db, b, 'planet', post, 'spam', '', NOW))).toBe('bad_input')
    expect(codeOf(() => createReport(db, b, 'post', 'nope', 'spam', '', NOW))).toBe('unknown_target')
    createReport(db, b, 'post', post, 'spam', 'details', NOW)
    expect(codeOf(() => createReport(db, b, 'post', post, 'hate', '', NOW))).toBe('duplicate')
    createReport(db, e, 'post', post, 'harassment', '', NOW)
    expect(reportQueue(db, NOW)[0]).toMatchObject({ targetType: 'post', targetId: post, count: 2, priority: 2, preview: 'rude words' })
    expect(codeOf(() => createReport(db, b, 'user', 'alpha', 'impersonation', '', NOW))).toBeUndefined()
    expect(codeOf(() => createReport(db, a, 'user', 'alpha', 'spam', '', NOW))).toBe('unknown_target')
  })

  test('are capped at 20 a day', () => {
    const { db, a, b } = world()
    for (let index = 0; index < 20; index++) createReport(db, b, 'post', createPost(db, a, chirp(`p${index}`), NOW + index * 10_000), 'spam', '', NOW)
    expect(codeOf(() => createReport(db, b, 'post', createPost(db, a, chirp('last'), NOW + 210_000), 'spam', '', NOW))).toBe('too_many')
    expect(codeOf(() => createReport(db, b, 'post', createPost(db, a, chirp('later'), NOW + DAY), 'spam', '', NOW + DAY + 1))).toBeUndefined()
  })
})

describe('sanctions', () => {
  test('respect rank, ranges and roles', () => {
    const { db, a, b, d, e, mod, admin } = world()
    expect(codeOf(() => sanction(db, { id: b, role: 'user' }, a, warn, NOW))).toBe('forbidden')
    expect(codeOf(() => sanction(db, mod, d, warn, NOW))).toBe('rank')
    expect(codeOf(() => sanction(db, mod, e, warn, NOW))).toBe('rank')
    expect(codeOf(() => sanction(db, mod, a, { ...warn, reason: 'no' }, NOW))).toBe('bad_input')
    expect(codeOf(() => sanction(db, mod, a, { action: 'limit_no_post', amount: 0, reason: 'Spamming' }, NOW))).toBe('bad_input')
    expect(codeOf(() => sanction(db, mod, a, { action: 'limit_no_post', amount: 721, reason: 'Spamming' }, NOW))).toBe('bad_input')
    expect(codeOf(() => sanction(db, mod, a, { action: 'suspend', amount: 8, reason: 'Too long' }, NOW))).toBe('bad_input')
    expect(codeOf(() => sanction(db, admin, a, { action: 'suspend', amount: 8, reason: 'Long enough' }, NOW))).toBeUndefined()
    expect(codeOf(() => sanction(db, mod, b, { action: 'ban', amount: 0, reason: 'Nope' }, NOW))).toBe('forbidden')
  })

  test('warnings add strikes and notify, notes do neither', () => {
    const { db, b, mod } = world()
    sanction(db, mod, b, warn, NOW)
    expect(strikePoints(db, b, NOW)).toBe(1)
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'moderation.action'", b)).not.toBeNull()
    sanction(db, mod, b, { action: 'note', amount: 0, reason: 'Watching' }, NOW)
    expect(strikePoints(db, b, NOW)).toBe(1)
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND kind = 'moderation.action'", b)?.n).toBe(1)
  })

  test('limits block posting until they expire, and slow mode spaces posts', () => {
    const { db, b, mod } = world()
    sanction(db, mod, b, { action: 'limit_no_post', amount: 2, reason: 'Spamming' }, NOW)
    expect(() => createPost(db, b, chirp('x'), NOW + HOUR)).toThrow(AppError)
    expect(() => createPost(db, b, chirp('y'), NOW + 3 * HOUR)).not.toThrow()
    sanction(db, mod, b, { action: 'limit_slow_mode', amount: 24, reason: 'Flooding' }, NOW + 3 * HOUR)
    expect(() => createPost(db, b, chirp('z'), NOW + 3 * HOUR + 60_000)).toThrow(AppError)
    expect(() => createPost(db, b, chirp('w'), NOW + 3 * HOUR + 121_000)).not.toThrow()
  })

  test('suspensions end by themselves; bans revoke sessions and need the admin to lift', () => {
    const { db, a, b, mod, admin } = world()
    sanction(db, mod, a, { action: 'suspend', amount: 3, reason: 'Cooling off' }, NOW)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', a)?.status).toBe('suspended')
    expect(strikePoints(db, a, NOW)).toBe(2)
    expireSanctions(db, NOW + 2 * DAY)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', a)?.status).toBe('suspended')
    expireSanctions(db, NOW + 4 * DAY)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', a)?.status).toBe('active')

    const session = createSession(db, b, { ipHash: null, userAgent: null }, NOW)
    expect(findSession(db, session.token, NOW)).not.toBeNull()
    const ban = sanction(db, admin, b, { action: 'ban', amount: 0, reason: 'Harassment' }, NOW)
    expect(findSession(db, session.token, NOW)).toBeNull()
    expect(codeOf(() => restoreAction(db, mod, ban, NOW))).toBe('forbidden')
    restoreAction(db, admin, ban, NOW)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', b)?.status).toBe('active')
    expect(codeOf(() => restoreAction(db, admin, ban, NOW))).toBe('closed')
  })

  test('reaching 5 strike points suspends automatically, and reversing a warning removes its point', () => {
    const { db, a, mod } = world()
    const first = sanction(db, mod, a, warn, NOW)
    for (let index = 1; index < 4; index++) sanction(db, mod, a, warn, NOW + index)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', a)?.status).toBe('active')
    sanction(db, mod, a, warn, NOW + 5)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', a)?.status).toBe('suspended')
    expect(db.get<{ automated: number }>("SELECT automated FROM moderation_actions WHERE action = 'suspend'")?.automated).toBe(1)
    restoreAction(db, mod, first, NOW + 6)
    expect(strikePoints(db, a, NOW + 6)).toBe(4)
  })
})

describe('report decisions', () => {
  test('remove content, dismiss, sanction the owner, and refuse impossible removals', () => {
    const { db, a, b, mod } = world()
    const post = createPost(db, a, chirp('spam spam'), NOW)
    createReport(db, b, 'post', post, 'spam', '', NOW)
    handleReport(db, mod, 'post', post, { action: 'remove', amount: 0, reason: 'Spam' }, NOW)
    expect(getVisible(db, b, post)).toBeNull()
    expect(db.get<{ status: string }>('SELECT status FROM reports')?.status).toBe('actioned')
    expect(strikePoints(db, a, NOW)).toBe(1)
    expect(codeOf(() => handleReport(db, mod, 'post', post, { action: 'dismiss', amount: 0, reason: '' }, NOW))).toBe('not_found')

    const fine = createPost(db, a, chirp('fine'), NOW + 1)
    createReport(db, b, 'post', fine, 'other', '', NOW)
    handleReport(db, mod, 'post', fine, { action: 'dismiss', amount: 0, reason: '' }, NOW)
    expect(getVisible(db, b, fine)).not.toBeNull()
    expect(strikePoints(db, a, NOW)).toBe(1)

    createReport(db, b, 'user', 'alpha', 'harassment', '', NOW)
    const userId = a
    expect(codeOf(() => handleReport(db, mod, 'user', userId, { action: 'remove', amount: 0, reason: 'Cannot remove a bird' }, NOW))).toBe('bad_input')
    handleReport(db, mod, 'user', userId, warn, NOW)
    expect(strikePoints(db, a, NOW)).toBe(2)
  })

  test('remove events, nests and species suggestions', () => {
    const { db, a, b, mod } = world()
    const species = db.get<{ id: string }>("SELECT id FROM species WHERE status = 'active' LIMIT 1")?.id ?? ''
    const event = createEvent(db, { id: a, role: 'user' }, { title: 'Bad event', description: '', startsAt: NOW + DAY, endsAt: NOW + DAY + 2 * HOUR, regionId: null, nestSlug: null, capacity: null, kind: 'community', feathers: 0 }, NOW)
    createNest(db, a, { slug: 'club', name: 'Club', description: '', visibility: 'public', regionId: null })
    const nest = openNest(db, a, 'club')?.id ?? ''
    const proposal = submitProposal(db, a, species, { kind: 'name', name: 'Zyxa' }, NOW)
    const targets: [string, string][] = [['event', event], ['nest', nest], ['proposal', proposal]]
    for (const [type, id] of targets) {
      createReport(db, b, type, id, 'other', '', NOW)
      handleReport(db, mod, type, id, { action: 'remove', amount: 0, reason: 'Against the rules' }, NOW)
    }
    expect(eventById(db, b, event, NOW)?.phase).toBe('cancelled')
    expect(openNest(db, a, 'club')).toBeNull()
    expect(db.get<{ status: string }>('SELECT status FROM species_proposals WHERE id = ?', proposal)?.status).toBe('rejected')
    expect(strikePoints(db, a, NOW)).toBe(3)
  })
})

describe('appeals', () => {
  test('are filed once, reviewed by someone else, and overturning undoes the action', () => {
    const { db, b, c, mod, mod2, admin } = world()
    const action = sanction(db, mod, b, { action: 'suspend', amount: 3, reason: 'Cooling off' }, NOW)
    expect(codeOf(() => createAppeal(db, c, action, 'not mine', NOW))).toBe('not_found')
    expect(codeOf(() => createAppeal(db, b, action, '   ', NOW))).toBe('bad_input')
    const appeal = createAppeal(db, b, action, 'I disagree', NOW)
    expect(codeOf(() => createAppeal(db, b, action, 'again', NOW))).toBe('duplicate')
    expect(myActions(db, b)[0]).toMatchObject({ id: action, appeal: 'open', reverted: false })

    expect(codeOf(() => resolveAppeal(db, mod, appeal, true, 'ok', NOW))).toBe('forbidden')
    resolveAppeal(db, mod2, appeal, true, 'Fair point', NOW)
    expect(db.get<{ status: string }>('SELECT status FROM users WHERE id = ?', b)?.status).toBe('active')
    expect(strikePoints(db, b, NOW)).toBe(0)
    expect(myActions(db, b)[0]).toMatchObject({ appeal: 'overturned', reverted: true })
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'moderation.appeal'", b)).not.toBeNull()
    expect(codeOf(() => resolveAppeal(db, mod2, appeal, false, '', NOW))).toBe('closed')

    const warning = sanction(db, mod, b, warn, NOW)
    const second = createAppeal(db, b, warning, 'Still unfair', NOW)
    resolveAppeal(db, admin, second, false, 'Standing by it', NOW)
    expect(strikePoints(db, b, NOW)).toBe(1)
    expect(myActions(db, b)[0]?.appeal).toBe('upheld')

    const ban = sanction(db, admin, b, { action: 'ban', amount: 0, reason: 'Repeat abuse' }, NOW)
    const banAppeal = createAppeal(db, b, ban, 'Please', NOW)
    expect(codeOf(() => resolveAppeal(db, mod2, banAppeal, true, '', NOW))).toBe('forbidden')
  })
})

describe('roles and audit', () => {
  test('only the admin changes roles, never for another admin, and decisions are audited', () => {
    const { db, a, c, e, mod, admin } = world()
    expect(codeOf(() => setRole(db, mod, a, 'moderator', NOW))).toBe('forbidden')
    expect(codeOf(() => setRole(db, admin, e, 'user', NOW))).toBe('rank')
    setRole(db, admin, a, 'moderator', NOW)
    expect(db.get<{ role: string }>('SELECT role FROM users WHERE id = ?', a)?.role).toBe('moderator')
    setRole(db, admin, c, 'user', NOW)
    sanction(db, mod, db.get<{ id: string }>("SELECT user_id AS id FROM profiles WHERE handle = 'bravo'")?.id ?? '', warn, NOW)
    expect(recentAudit(db).map((row) => row.action)).toEqual(expect.arrayContaining(['mod.role', 'mod.warn']))
    expect(() => db.run('DELETE FROM audit_log')).toThrow()
  })
})