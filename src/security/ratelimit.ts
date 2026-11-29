import { AppError } from '../runtime/errors.ts'

export interface RateDecision {
  readonly allowed: boolean
  readonly retryAfterSeconds: number
}

interface Entry {
  start: number
  count: number
  prev: number
}

export class RateLimiter {
  private readonly entries = new Map<string, Entry>()
  private operations = 0

  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  consume(key: string, now: number = Date.now()): RateDecision {
    if (++this.operations % 1000 === 0 || this.entries.size > 100_000) this.sweep(now)
    let entry = this.entries.get(key)
    if (!entry) {
      entry = { start: now, count: 0, prev: 0 }
      this.entries.set(key, entry)
    }
    const elapsed = now - entry.start
    if (elapsed >= this.windowMs) {
      const windows = Math.floor(elapsed / this.windowMs)
      entry.prev = windows === 1 ? entry.count : 0
      entry.count = 0
      entry.start += windows * this.windowMs
    }
    const weight = 1 - (now - entry.start) / this.windowMs
    const estimate = entry.prev * weight + entry.count
    if (estimate + 1 > this.limit) {
      const wait = Math.ceil((entry.start + this.windowMs - now) / 1000)
      return { allowed: false, retryAfterSeconds: Math.max(1, wait) }
    }
    entry.count++
    return { allowed: true, retryAfterSeconds: 0 }
  }

  sweep(now: number = Date.now()): void {
    for (const [key, entry] of this.entries) {
      if (now - entry.start > this.windowMs * 2) this.entries.delete(key)
    }
  }

  get size(): number {
    return this.entries.size
  }
}

export function enforce(limiter: RateLimiter, key: string): void {
  const decision = limiter.consume(key)
  if (!decision.allowed) throw new AppError('rate_limited', 'Too many requests. Slow down a little.', { retryAfter: decision.retryAfterSeconds })
}