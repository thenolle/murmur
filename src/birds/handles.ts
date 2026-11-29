import type { Db } from '../db/database.ts'

export const reservedHandles: ReadonlySet<string> = new Set([
  'admin', 'administrator', 'moderator', 'mod', 'murmur', 'support', 'help', 'system', 'staff', 'team', 'official', 'null',
  'undefined', 'api', 'auth', 'assets', 'welcome', 'settings', 'me', 'home', 'login', 'logout', 'root', 'security', 'abuse'
])

export type HandleProblem = 'handle_invalid' | 'handle_reserved'

export function checkHandle(handle: string): HandleProblem | null {
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) return 'handle_invalid'
  if (reservedHandles.has(handle)) return 'handle_reserved'
  return null
}

export function handleTaken(db: Db, handle: string): boolean {
  return db.get('SELECT 1 AS taken FROM profiles WHERE handle = ?', handle) !== null
}

export function suggestHandle(db: Db, name: string): string {
  let base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18)
  if (base.length < 3) base = `${base}bird`.slice(0, 18)
  if (checkHandle(base) === null && !handleTaken(db, base)) return base
  for (let n = 2; n < 10_000; n++) {
    const candidate = `${base}${n}`
    if (checkHandle(candidate) === null && !handleTaken(db, candidate)) return candidate
  }
  return `${base}${Date.now() % 100_000}`.slice(0, 24)
}