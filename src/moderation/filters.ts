import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { size } from '../posts/text.ts'
import { audit } from '../runtime/audit.ts'
import { AppError } from '../runtime/errors.ts'
import { autoLimit } from './actions.ts'
import { ModerationError } from './errors.ts'

export type Rule = { id: string; kind: string; pattern: string; action: string; severity: number; scope: string; enabled: boolean }
type Verdict = { flags: string[]; limit: boolean }
type Link = { url: string; host: string }
type Scope = 'posts' | 'messages'

const DAY = 86_400_000
const kinds = ['word', 'link', 'domain']
const actions = ['block', 'flag', 'limit']
const scopes = ['all', 'posts', 'messages']

const normalize = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function linksIn(text: string): Link[] {
  const found: Link[] = []
  for (const match of text.match(/(?:https?:\/\/|www\.)[^\s<>"']+/gi) ?? []) {
    const url = match.toLowerCase()
    try {
      found.push({ url, host: new URL(url.startsWith('www.') ? `https://${url}` : url).hostname.replace(/^www\./, '') })
    } catch {
      continue
    }
  }
  return found
}

function hits(rule: Pick<Rule, 'kind' | 'pattern'>, norm: string, links: Link[]): boolean {
  if (rule.kind === 'word') return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(rule.pattern)}($|[^\\p{L}\\p{N}])`, 'u').test(norm)
  if (rule.kind === 'link') return links.some((link) => link.url.includes(rule.pattern))
  return links.some((link) => link.host === rule.pattern || link.host.endsWith(`.${rule.pattern}`))
}

export function listRules(db: Db): Rule[] {
  return db
    .all<Omit<Rule, 'enabled'> & { enabled: number }>('SELECT id, kind, pattern, action, severity, scope, enabled FROM filter_rules ORDER BY severity DESC, created_at')
    .map((row) => ({ ...row, enabled: row.enabled === 1 }))
}

export function matchRules(db: Db, text: string, scope: Scope): Rule[] {
  const norm = normalize(text)
  const links = linksIn(text)
  return listRules(db).filter((rule) => rule.enabled && (rule.scope === 'all' || rule.scope === scope) && hits(rule, norm, links))
}

export function assertClean(db: Db, text: string, scope: Scope): void {
  if (matchRules(db, text, scope).some((rule) => rule.action === 'block')) throw new AppError('bad_request', 'That text is not allowed here.')
}

export function screen(db: Db, userId: string, text: string, scope: Scope, now: number): Verdict {
  const rules = matchRules(db, text, scope)
  if (rules.some((rule) => rule.action === 'block')) throw new AppError('bad_request', 'That text is not allowed here.')
  const norm = normalize(text)
  const [table, who] = scope === 'posts' ? ['posts', 'author_id'] : ['messages', 'sender_id']
  const recent = db.all<{ body: string; createdAt: number }>(
    `SELECT body, created_at AS createdAt FROM ${table} WHERE ${who} = ? AND created_at > ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 60`, userId, now - 600_000
  )
  if (norm.length >= 8 && recent.filter((row) => normalize(row.body) === norm).length >= 3) {
    throw new AppError('rate_limited', 'You already sent this a few times. Wait a bit before repeating it.', { retryAfter: 600 })
  }
  if (recent.filter((row) => row.createdAt > now - 60_000).length >= (scope === 'posts' ? 10 : 20)) {
    throw new AppError('rate_limited', 'You are going too fast. Slow down for a minute.', { retryAfter: 60 })
  }
  if (linksIn(text).length > 3) {
    const joined = db.get<{ at: number }>('SELECT created_at AS at FROM profiles WHERE user_id = ?', userId)?.at ?? 0
    if (now - joined < 7 * DAY) throw new AppError('bad_request', 'New accounts can include up to 3 links.')
  }
  const flagged = rules.filter((rule) => rule.action !== 'block')
  return { flags: flagged.map((rule) => rule.id), limit: flagged.some((rule) => rule.action === 'limit') }
}

export function afterAccept(tx: Db, userId: string, verdict: Verdict, target: { type: string; id: string }, now: number): void {
  if (verdict.flags.length === 0) return
  tx.run(
    "INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, source, priority, created_at) VALUES (?, NULL, ?, ?, 'automated', ?, 'automation', 1, ?)",
    newId(now), target.type, target.id, `Matched filter rules: ${verdict.flags.join(', ')}`, now
  )
  const slow = tx.get("SELECT 1 AS found FROM user_limits WHERE user_id = ? AND kind = 'slow_mode' AND (expires_at IS NULL OR expires_at > ?)", userId, now)
  if (verdict.limit && slow === null) autoLimit(tx, userId, 'slow_mode', 6, 'Automatic: your recent text matched a safety rule', now)
}

type RuleInput = { kind: string; pattern: string; action: string; severity: number; scope: string }

export function addRule(db: Db, actor: { id: string; role: string }, input: RuleInput, now: number = Date.now()): string {
  if (actor.role !== 'admin') throw new ModerationError('forbidden')
  const pattern = normalize(input.pattern).replace(/\s+/g, ' ').trim()
  const badPattern = size(pattern) < 2 || size(pattern) > 80 || /\p{C}/u.test(pattern) || (input.kind === 'domain' && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(pattern))
  if (!kinds.includes(input.kind) || !actions.includes(input.action) || !scopes.includes(input.scope) || badPattern) throw new ModerationError('bad_input')
  if (!Number.isInteger(input.severity) || input.severity < 1 || input.severity > 10) throw new ModerationError('bad_input')
  return db.transaction((tx) => {
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM filter_rules')?.n ?? 0) >= 200) throw new ModerationError('too_many')
    if (tx.get('SELECT 1 AS found FROM filter_rules WHERE kind = ? AND pattern = ? AND scope = ?', input.kind, pattern, input.scope) !== null) throw new ModerationError('duplicate')
    const id = newId(now)
    tx.run('INSERT INTO filter_rules (id, kind, pattern, action, severity, scope, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, input.kind, pattern, input.action, input.severity, input.scope, actor.id, now)
    audit(tx, { actorId: actor.id, action: 'mod.filter.add', targetType: 'filter', targetId: id, data: { kind: input.kind, action: input.action, scope: input.scope } }, now)
    return id
  })
}

export function setRuleEnabled(db: Db, actor: { id: string; role: string }, id: string, enabled: boolean, now: number = Date.now()): void {
  if (actor.role !== 'admin') throw new ModerationError('forbidden')
  db.transaction((tx) => {
    if (tx.run('UPDATE filter_rules SET enabled = ? WHERE id = ?', enabled ? 1 : 0, id).changes === 0) throw new ModerationError('not_found')
    audit(tx, { actorId: actor.id, action: 'mod.filter.toggle', targetType: 'filter', targetId: id, data: { enabled } }, now)
  })
}

export function deleteRule(db: Db, actor: { id: string; role: string }, id: string, now: number = Date.now()): void {
  if (actor.role !== 'admin') throw new ModerationError('forbidden')
  db.transaction((tx) => {
    if (tx.run('DELETE FROM filter_rules WHERE id = ?', id).changes === 0) throw new ModerationError('not_found')
    audit(tx, { actorId: actor.id, action: 'mod.filter.delete', targetType: 'filter', targetId: id }, now)
  })
}