import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'

type EconomyErrorCode = 'insufficient' | 'already_claimed' | 'not_ready' | 'unknown' | 'owned' | 'species_locked' | 'sold_out' | 'unavailable' | 'no_wallet'

export class EconomyError extends Error {
  readonly code: EconomyErrorCode

  constructor(code: EconomyErrorCode) {
    super(code)
    this.name = 'EconomyError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  insufficient: 'You do not have enough feathers.',
  already_claimed: 'Already claimed for this period.',
  not_ready: 'Finish the goal first.',
  unknown: 'That item could not be found.',
  owned: 'You already own this.',
  species_locked: 'This item belongs to another species.',
  sold_out: 'Sold out.',
  unavailable: 'This is not available right now.',
  no_wallet: 'Hatch your bird first.'
}

export const economyText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))

type Ref = { type: string; id: string }

export function wallet(db: Db, userId: string): { balance: number; lifetime: number } | null {
  return db.get<{ balance: number; lifetime: number }>('SELECT balance, lifetime_earned AS lifetime FROM wallets WHERE user_id = ?', userId)
}

export function credit(db: Db, userId: string, amount: number, reason: string, ref: Ref | null, key: string | null, now: number = Date.now()): boolean {
  if (!Number.isInteger(amount) || amount < 1) throw new RangeError('amount must be a positive integer')
  return db.transaction((tx) => {
    if (key !== null && tx.get('SELECT 1 AS found FROM feather_ledger WHERE idempotency_key = ?', key) !== null) return false
    const row = tx.get<{ balance: number }>('SELECT balance FROM wallets WHERE user_id = ?', userId)
    if (!row) throw new EconomyError('no_wallet')
    const after = row.balance + amount
    tx.run('UPDATE wallets SET balance = ?, lifetime_earned = lifetime_earned + ?, updated_at = ? WHERE user_id = ?', after, amount, now, userId)
    tx.run(
      'INSERT INTO feather_ledger (id, user_id, delta, balance_after, reason, ref_type, ref_id, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newId(now), userId, amount, after, reason, ref?.type ?? null, ref?.id ?? null, key, now
    )
    return true
  })
}

export function debit(db: Db, userId: string, amount: number, reason: string, ref: Ref | null, now: number = Date.now()): string | null {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('amount must be a non-negative integer')
  if (amount === 0) return null
  return db.transaction((tx) => {
    const row = tx.get<{ balance: number }>('SELECT balance FROM wallets WHERE user_id = ?', userId)
    if (!row) throw new EconomyError('no_wallet')
    if (row.balance < amount) throw new EconomyError('insufficient')
    const after = row.balance - amount
    const id = newId(now)
    tx.run('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?', after, now, userId)
    tx.run(
      'INSERT INTO feather_ledger (id, user_id, delta, balance_after, reason, ref_type, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, userId, -amount, after, reason, ref?.type ?? null, ref?.id ?? null, now
    )
    return id
  })
}

export function ledger(db: Db, userId: string, limit = 20): { delta: number; balanceAfter: number; reason: string; createdAt: number }[] {
  return db.all('SELECT delta, balance_after AS balanceAfter, reason, created_at AS createdAt FROM feather_ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?', userId, limit)
}

const DAY = 86_400_000
const dailyKey = (userId: string, at: number): string => `daily:${userId}:${new Date(at).toISOString().slice(0, 10)}`

export function dailyStatus(db: Db, userId: string, now: number): { claimed: boolean; days: number; next: number } {
  const has = (at: number): boolean => db.get('SELECT 1 AS found FROM feather_ledger WHERE idempotency_key = ?', dailyKey(userId, at)) !== null
  let days = 0
  for (let back = 1; back <= 6 && has(now - back * DAY); back++) days++
  return { claimed: has(now), days, next: 50 + 10 * days }
}

export function claimDaily(db: Db, userId: string, now: number = Date.now()): number {
  return db.transaction((tx) => {
    const status = dailyStatus(tx, userId, now)
    if (status.claimed) throw new EconomyError('already_claimed')
    credit(tx, userId, status.next, 'daily', null, dailyKey(userId, now), now)
    return status.next
  })
}