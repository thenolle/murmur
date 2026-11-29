import { describe, expect, test } from 'bun:test'
import { clearCookie, cookieNames, parseCookies, serializeCookie } from '../../src/security/cookies.ts'

describe('cookies', () => {
  test('parses, keeping the first duplicate', () => {
    const cookies = parseCookies('a=1; b=2; a=3')
    expect(cookies.get('a')).toBe('1')
    expect(cookies.get('b')).toBe('2')
    expect(parseCookies(null).size).toBe(0)
  })

  test('serializes with safe defaults', () => {
    const cookie = serializeCookie('murmur_session', 'abc', { maxAge: 60, secure: true })
    for (const part of ['Path=/', 'Max-Age=60', 'HttpOnly', 'Secure', 'SameSite=Lax']) expect(cookie).toContain(part)
  })

  test('rejects unsafe names and values', () => {
    expect(() => serializeCookie('bad name', 'x')).toThrow()
    expect(() => serializeCookie('ok', 'a;b')).toThrow()
  })

  test('clears and prefixes by scheme', () => {
    expect(clearCookie('x', false)).toContain('Max-Age=0')
    expect(cookieNames('https://murmur.example').session).toBe('__Host-murmur_session')
    expect(cookieNames('http://localhost:3000').session).toBe('murmur_session')
  })
})