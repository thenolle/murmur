import { describe, expect, test } from 'bun:test'
import { handleReport, strikePoints } from '../../src/moderation/actions.ts'
import { ModerationError } from '../../src/moderation/errors.ts'
import { addRule, deleteRule, listRules, matchRules, setRuleEnabled } from '../../src/moderation/filters.ts'
import { createReport, reportQueue } from '../../src/moderation/reports.ts'
import { recentAudit } from '../../src/moderation/query.ts'
import { editPost, createPost } from '../../src/posts/create.ts'
import { sendMessage, startDm } from '../../src/messages/service.ts'
import { AppError } from '../../src/runtime/errors.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const NOW = Date.UTC(2026, 10, 29, 12)
const DAY = 86_400_000

function world() {
  const db = seededDb()
  const [a, b, c, d] = ['alpha', 'bravo', 'charlie', 'delta'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string]
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", d)
  db.run('UPDATE profiles SET created_at = ?', NOW - 30 * DAY)
  return { db, a, b, c, admin: { id: d, role: 'admin' }, mod: { id: c, role: 'moderator' } }
}

const chirp = (body: string) => ({
  kind: 'chirp' as const, body, title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: []
})
const rule = (extra: Partial<Parameters<typeof addRule>[2]> = {}) => ({ kind: 'word', pattern: 'badword', action: 'block', severity: 5, scope: 'all', ...extra })
const send = (body: string) => ({ body, mediaId: null, replyToId: null })

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof ModerationError ? error.code : 'other'
  }
  return undefined
}

describe('matching', () => {
  test('words respect boundaries, accents and phrases; links and domains match precisely', () => {
    const { db, admin } = world()
    addRule(db, admin, rule({ pattern: 'ass' }), NOW)
    addRule(db, admin, rule({ pattern: 'cafe', action: 'flag' }), NOW)
    addRule(db, admin, rule({ pattern: 'free money', action: 'flag' }), NOW)
    addRule(db, admin, rule({ kind: 'link', pattern: 'bit.ly/', action: 'flag' }), NOW)
    addRule(db, admin, rule({ kind: 'domain', pattern: 'evil.com', action: 'flag' }), NOW)
    const count = (text: string, scope: 'posts' | 'messages' = 'posts') => matchRules(db, text, scope).length

    expect(count('what a class')).toBe(0)
    expect(count('you ass')).toBe(1)
    expect(count('ASS!')).toBe(1)
    expect(count('Café ouvert')).toBe(1)
    expect(count('get FREE   money now')).toBe(0)
    expect(count('get free money now')).toBe(1)
    expect(count('see https://BIT.LY/abc')).toBe(1)
    expect(count('http://sub.evil.com/x and www.evil.com')).toBe(1)
    expect(count('http://notevil.com')).toBe(0)
    expect(count('http://evil.com.example.org')).toBe(0)
  })

  test('scope and the on/off switch are respected', () => {
    const { db, admin } = world()
    const id = addRule(db, admin, rule({ scope: 'messages' }), NOW)
    expect(matchRules(db, 'a badword here', 'posts')).toHaveLength(0)
    expect(matchRules(db, 'a badword here', 'messages')).toHaveLength(1)
    setRuleEnabled(db, admin, id, false, NOW)
    expect(matchRules(db, 'a badword here', 'messages')).toHaveLength(0)
    deleteRule(db, admin, id, NOW)
    expect(listRules(db)).toEqual([])
    expect(codeOf(() => deleteRule(db, admin, id, NOW))).toBe('not_found')
  })
})

describe('managing rules', () => {
  test('only the admin, with strict input, no duplicates, a cap, and an audit trail', () => {
    const { db, admin, mod } = world()
    expect(codeOf(() => addRule(db, mod, rule(), NOW))).toBe('forbidden')
    for (const bad of [{ kind: 'regex' }, { action: 'hold' }, { scope: 'profiles' }, { severity: 0 }, { severity: 11 }, { pattern: 'x' }, { kind: 'domain', pattern: 'not a domain' }]) {
      expect(codeOf(() => addRule(db, admin, rule(bad), NOW))).toBe('bad_input')
    }
    addRule(db, admin, rule({ pattern: 'Spam' }), NOW)
    expect(codeOf(() => addRule(db, admin, rule({ pattern: ' spam ' }), NOW))).toBe('duplicate')
    for (let index = 0; index < 199; index++) addRule(db, admin, rule({ pattern: `w${index}` }), NOW)
    expect(codeOf(() => addRule(db, admin, rule({ pattern: 'one-too-many' }), NOW))).toBe('too_many')
    expect(recentAudit(db).map((row) => row.action)).toContain('mod.filter.add')
  })
})

describe('enforcement', () => {
  test('block rejects posts and edits, flag and limit accept but report', () => {
    const { db, a, admin } = world()
    addRule(db, admin, rule({ pattern: 'forbiddenword' }), NOW)
    expect(() => createPost(db, a, chirp('this has forbiddenword in it'), NOW)).toThrow(AppError)
    const fine = createPost(db, a, chirp('totally fine'), NOW)
    addRule(db, admin, rule({ pattern: 'sneaky' }), NOW)
    expect(() => editPost(db, a, fine, 'now a sneaky edit', NOW + 1000)).toThrow(AppError)

    addRule(db, admin, rule({ pattern: 'suspicious', action: 'flag' }), NOW)
    const flagged = createPost(db, a, chirp('rather suspicious offer'), NOW + 5000)
    expect(db.get<{ source: string }>('SELECT source FROM reports WHERE target_id = ?', flagged)?.source).toBe('automation')
    expect(reportQueue(db, NOW).map((item) => item.targetId)).toContain(flagged)
    expect(db.get('SELECT 1 AS found FROM user_limits')).toBeNull()

    addRule(db, admin, rule({ pattern: 'scammy', action: 'limit' }), NOW)
    createPost(db, a, chirp('scammy again'), NOW + 10_000)
    createPost(db, a, chirp('scammy once more'), NOW + 200_000)
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM user_limits WHERE kind = 'slow_mode'")?.n).toBe(1)
    expect(db.get<{ automated: number }>("SELECT automated FROM moderation_actions WHERE action = 'limit'")?.automated).toBe(1)
  })

  test('spam heuristics stop repeats, bursts and link floods from new accounts', () => {
    const { db, a, b } = world()
    for (let index = 0; index < 3; index++) createPost(db, a, chirp('buy my cheap thing now'), NOW + index)
    expect(() => createPost(db, a, chirp('buy my cheap thing now'), NOW + 3)).toThrow(AppError)
    expect(() => createPost(db, a, chirp('something else entirely'), NOW + 4)).not.toThrow()
    expect(() => createPost(db, a, chirp('buy my cheap thing now'), NOW + 11 * 60_000)).not.toThrow()

    for (let index = 0; index < 10; index++) createPost(db, b, chirp(`p${index}`), NOW + index * 1000)
    expect(() => createPost(db, b, chirp('p10'), NOW + 10_000)).toThrow(AppError)
    expect(() => createPost(db, b, chirp('p11'), NOW + 120_000)).not.toThrow()

    const links = 'https://a.com https://b.com https://c.com https://d.com'
    db.run('UPDATE profiles SET created_at = ? WHERE user_id = ?', NOW, a)
    expect(() => createPost(db, a, chirp(links), NOW + 20 * 60_000)).toThrow(AppError)
    expect(() => createPost(db, a, chirp('https://a.com https://b.com https://c.com'), NOW + 21 * 60_000)).not.toThrow()
    db.run('UPDATE profiles SET created_at = ? WHERE user_id = ?', NOW - 30 * DAY, a)
    expect(() => createPost(db, a, chirp(links), NOW + 22 * 60_000)).not.toThrow()
  })
})

describe('messages', () => {
  test('filters apply, and recipients can report with context for moderators', () => {
    const { db, a, b, c, admin, mod } = world()
    const chat = startDm(db, a, 'bravo', NOW)
    addRule(db, admin, rule({ pattern: 'nastyword', scope: 'messages' }), NOW)
    addRule(db, admin, rule({ pattern: 'creep', scope: 'messages', action: 'flag' }), NOW)
    expect(() => sendMessage(db, a, chat, send('a nastyword'), NOW)).toThrow(AppError)

    sendMessage(db, a, chat, send('hello there'), NOW + 1000)
    const bad = sendMessage(db, a, chat, send('you creep'), NOW + 2000)
    expect(db.get<{ source: string }>('SELECT source FROM reports WHERE target_id = ?', bad)?.source).toBe('automation')

    expect(codeOf(() => createReport(db, a, 'message', bad, 'harassment', '', NOW))).toBe('unknown_target')
    expect(codeOf(() => createReport(db, c, 'message', bad, 'harassment', '', NOW))).toBe('unknown_target')
    createReport(db, b, 'message', bad, 'harassment', '', NOW)
    expect(reportQueue(db, NOW).find((item) => item.targetId === bad)).toMatchObject({ targetType: 'message', preview: 'you creep', context: ['@alpha: hello there'], count: 2 })

    handleReport(db, mod, 'message', bad, { action: 'remove', amount: 0, reason: 'Harassment' }, NOW)
    expect(db.get<{ deleted: number | null }>('SELECT deleted_at AS deleted FROM messages WHERE id = ?', bad)?.deleted).not.toBeNull()
    expect(strikePoints(db, a, NOW)).toBe(1)
  })
})