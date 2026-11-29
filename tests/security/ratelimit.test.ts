import { describe, expect, test } from 'bun:test'
import { RateLimiter } from '../../src/security/ratelimit.ts'

describe('RateLimiter', () => {
  test('allows up to the limit, then blocks with a retry hint', () => {
    const limiter = new RateLimiter(3, 1000)
    for (let i = 0; i < 3; i++) expect(limiter.consume('a', 0).allowed).toBe(true)
    const blocked = limiter.consume('a', 10)
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1)
  })

  test('keys are independent', () => {
    const limiter = new RateLimiter(1, 1000)
    expect(limiter.consume('a', 0).allowed).toBe(true)
    expect(limiter.consume('b', 0).allowed).toBe(true)
    expect(limiter.consume('a', 1).allowed).toBe(false)
  })

  test('recovers after idle windows', () => {
    const limiter = new RateLimiter(3, 1000)
    for (let i = 0; i < 3; i++) limiter.consume('a', 0)
    expect(limiter.consume('a', 2500).allowed).toBe(true)
  })

  test('weights the previous window', () => {
    const limiter = new RateLimiter(2, 1000)
    limiter.consume('a', 0)
    limiter.consume('a', 0)
    expect(limiter.consume('a', 1100).allowed).toBe(false)
    expect(limiter.consume('a', 1900).allowed).toBe(true)
  })

  test('sweeps stale keys', () => {
    const limiter = new RateLimiter(1, 1000)
    limiter.consume('a', 0)
    limiter.sweep(10_000)
    expect(limiter.size).toBe(0)
  })
})