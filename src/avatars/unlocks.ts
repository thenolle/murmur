import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import type { UnlockRule } from '../art/types.ts'

export function grantCosmetic(db: Db, userId: string, cosmeticId: string, source: string, now: number = Date.now()): boolean {
  const result = db.run(
    'INSERT INTO user_cosmetics (user_id, cosmetic_id, source, acquired_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
    userId, cosmeticId, source, now
  )
  if (result.changes === 0) return false
  if (source !== 'starter') {
    db.run(
      'INSERT INTO notifications (id, user_id, kind, ref_type, ref_id, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      newId(now), userId, 'cosmetic.unlocked', 'cosmetic', cosmeticId, JSON.stringify({ source }), now
    )
  }
  return true
}

export function evaluateUnlocks(db: Db, userId: string, now: number = Date.now()): string[] {
  const species = db.get<{ speciesId: string }>('SELECT species_id AS speciesId FROM profiles WHERE user_id = ?', userId)
  const stats = new Map(
    db.all<{ key: string; value: number }>('SELECT key, value FROM user_stats WHERE user_id = ?', userId).map((row): [string, number] => [row.key, row.value])
  )
  const candidates = db.all<{ id: string; rule: string; speciesId: string | null }>(
    `SELECT id, unlock_rule AS rule, species_id AS speciesId FROM cosmetics
     WHERE status = 'active' AND unlock_rule IS NOT NULL
       AND id NOT IN (SELECT cosmetic_id FROM user_cosmetics WHERE user_id = ?)`,
    userId
  )
  const unlocked: string[] = []
  for (const candidate of candidates) {
    if (candidate.speciesId !== null && candidate.speciesId !== species?.speciesId) continue
    const rule = JSON.parse(candidate.rule) as UnlockRule
    if (rule.type === 'starter') {
      if (grantCosmetic(db, userId, candidate.id, 'starter', now)) unlocked.push(candidate.id)
    } else if (rule.type === 'stat' && (stats.get(rule.key) ?? 0) >= rule.atLeast) {
      if (grantCosmetic(db, userId, candidate.id, `stat:${rule.key}`, now)) unlocked.push(candidate.id)
    }
  }
  return unlocked
}

export function bumpStat(db: Db, userId: string, key: string, by = 1, now: number = Date.now()): string[] {
  if (!Number.isInteger(by) || by < 1) throw new RangeError('by must be a positive integer')
  db.run(
    `INSERT INTO user_stats (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = value + excluded.value, updated_at = excluded.updated_at`,
    userId, key, by, now
  )
  return evaluateUnlocks(db, userId, now)
}

export function raiseStat(db: Db, userId: string, key: string, atLeast: number, now: number = Date.now()): string[] {
  db.run(
    `INSERT INTO user_stats (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = MAX(value, excluded.value), updated_at = excluded.updated_at`,
    userId, key, Math.max(0, Math.floor(atLeast)), now
  )
  return evaluateUnlocks(db, userId, now)
}

export function grantByReason(db: Db, userId: string, reason: string, now: number = Date.now()): string[] {
  const rows = db.all<{ id: string; rule: string }>("SELECT id, unlock_rule AS rule FROM cosmetics WHERE status = 'active' AND unlock_rule IS NOT NULL")
  const granted: string[] = []
  for (const row of rows) {
    const rule = JSON.parse(row.rule) as UnlockRule
    if (rule.type === 'grant' && rule.reason === reason && grantCosmetic(db, userId, row.id, `grant:${reason}`, now)) granted.push(row.id)
  }
  return granted
}