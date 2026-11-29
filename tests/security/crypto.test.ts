import { describe, expect, test } from 'bun:test'
import { createKeys, hashIp, hmacHex, randomToken, safeEqual } from '../../src/security/crypto.ts'
import { contentSecurityPolicy } from '../../src/security/headers.ts'
import { clientIp } from '../../src/security/ip.ts'

describe('crypto', () => {
  test('random tokens are unique and url-safe', () => {
    const a = randomToken(32)
    expect(a).toHaveLength(43)
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(randomToken(32)).not.toBe(a)
  })

  test('hmac depends on the key', () => {
    expect(hmacHex('k1', 'data')).toBe(hmacHex('k1', 'data'))
    expect(hmacHex('k1', 'data')).not.toBe(hmacHex('k2', 'data'))
  })

  test('safeEqual compares whole strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abd')).toBe(false)
    expect(safeEqual('abc', 'abcd')).toBe(false)
  })

  test('ip hashes are short and stable', () => {
    const keys = createKeys('s'.repeat(40), 'i'.repeat(40))
    expect(hashIp(keys, '1.2.3.4')).toHaveLength(32)
    expect(hashIp(keys, '1.2.3.4')).toBe(hashIp(keys, '1.2.3.4'))
  })
})

describe('headers and ip', () => {
  test('csp follows the origin scheme', () => {
    expect(contentSecurityPolicy('http://localhost:3000')).toContain('ws://localhost:3000')
    expect(contentSecurityPolicy('http://localhost:3000')).not.toContain('upgrade-insecure-requests')
    expect(contentSecurityPolicy('https://murmur.example')).toContain('wss://murmur.example')
    expect(contentSecurityPolicy('https://murmur.example')).toContain('upgrade-insecure-requests')
  })

  test('client ip only trusts the proxy header when enabled', () => {
    const request = new Request('http://x.test', { headers: { 'x-forwarded-for': '9.9.9.9, 1.2.3.4' } })
    expect(clientIp(request, false)).toBe('direct')
    expect(clientIp(request, true)).toBe('1.2.3.4')
    expect(clientIp(new Request('http://x.test'), true)).toBe('unknown')
  })
})