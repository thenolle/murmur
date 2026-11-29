import { describe, expect, test } from 'bun:test'
import { buildAuthorizationUrl, exchangeCode, parseIdToken, pkceChallenge } from '../../src/auth/google.ts'
import { AppError } from '../../src/runtime/errors.ts'
import { fakeIdToken, validClaims } from '../helpers/auth.ts'

const parse = (claims: Record<string, unknown>, nowMs = Date.now()) => parseIdToken(fakeIdToken(claims), 'client-id', 'nonce-1', nowMs)

describe('google', () => {
  test('pkce matches the RFC 7636 example', () => {
    expect(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })

  test('builds the authorization url', () => {
    const url = new URL(buildAuthorizationUrl('client-id', 'http://localhost:3000/auth/google/callback', { state: 's', nonce: 'n', verifier: 'v' }))
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('scope')).toBe('openid email')
    expect(url.searchParams.get('state')).toBe('s')
  })

  test('accepts a valid token', () => {
    expect(parse(validClaims())).toEqual({ sub: 'google-sub-1', email: 'admin@example.test', emailVerified: true })
  })

  test.each([
    ['issuer', { iss: 'https://evil.test' }],
    ['audience', { aud: 'someone-else' }],
    ['nonce', { nonce: 'other' }],
    ['expiry', { exp: 1 }],
    ['verification', { email_verified: false }],
    ['subject', { sub: '' }]
  ])('rejects a bad %s', (_name, override) => {
    expect(() => parse(validClaims(override))).toThrow(AppError)
  })

  test('rejects malformed tokens', () => {
    expect(() => parseIdToken('nope', 'client-id', 'nonce-1', Date.now())).toThrow(AppError)
  })

  test('exchanges a code', async () => {
    let body = new URLSearchParams()
    const token = await exchangeCode(
      { clientId: 'client-id', clientSecret: 'secret' },
      'http://localhost:3000/auth/google/callback',
      'the-code',
      'the-verifier',
      async (_input, init) => {
        body = new URLSearchParams(String(init?.body))
        return Response.json({ id_token: 'abc.def.ghi' })
      }
    )
    expect(token).toBe('abc.def.ghi')
    expect(body.get('code_verifier')).toBe('the-verifier')
    expect(body.get('grant_type')).toBe('authorization_code')
  })

  test('surfaces upstream failures', async () => {
    await expect(
      exchangeCode({ clientId: 'a', clientSecret: 'b' }, 'x', 'c', 'v', async () => new Response('no', { status: 400 }))
    ).rejects.toBeInstanceOf(AppError)
  })
})