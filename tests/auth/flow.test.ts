import { describe, expect, test } from 'bun:test'
import { createApp } from '@gambrel/core'
import type { App } from '@gambrel/core'
import { pkceChallenge } from '../../src/auth/google.ts'
import type { Fetcher } from '../../src/auth/google.ts'
import { registerAuthRoutes } from '../../src/auth/routes.ts'
import { createLogger } from '../../src/runtime/log.ts'
import { createKeys } from '../../src/security/crypto.ts'
import { installSecurity } from '../../src/security/pipeline.ts'
import { config, fakeIdToken, validClaims } from '../helpers/auth.ts'
import { memoryDb } from '../helpers/db.ts'

const origin = 'http://localhost:3000'

function setup() {
  const db = memoryDb()
  const keys = createKeys(config.auth.secret, config.auth.identitySecret)
  const log = createLogger('error', true)
  const state = { nonce: '', challenge: '' }
  const fetchImpl: Fetcher = async (_input, init) => {
    const body = new URLSearchParams(String(init?.body))
    if (pkceChallenge(body.get('code_verifier') ?? '') !== state.challenge) return new Response('bad verifier', { status: 400 })
    return Response.json({ id_token: fakeIdToken(validClaims({ nonce: state.nonce })) })
  }
  const app = createApp()
  installSecurity(app, { config, log, db, keys })
  registerAuthRoutes(app, { config, log, db, keys, fetch: fetchImpl })
  return { app, db, state }
}

function cookieFrom(response: Response, name: string): string {
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`))?.split(';')[0] ?? ''
}

async function beginLogin(app: App, state: { nonce: string; challenge: string }, query = '') {
  const login = await app.fetch(new Request(`${origin}/auth/google/login${query}`))
  const url = new URL(login.headers.get('location') ?? '')
  state.nonce = url.searchParams.get('nonce') ?? ''
  state.challenge = url.searchParams.get('code_challenge') ?? ''
  return { login, state: url.searchParams.get('state') ?? '', oauthCookie: cookieFrom(login, 'murmur_oauth') }
}

async function signIn(app: App, state: { nonce: string; challenge: string }) {
  const begun = await beginLogin(app, state)
  const callback = await app.fetch(
    new Request(`${origin}/auth/google/callback?code=abc&state=${begun.state}`, { headers: { cookie: begun.oauthCookie } })
  )
  return { callback, sessionCookie: cookieFrom(callback, 'murmur_session'), begun }
}

async function session(app: App, sessionCookie: string) {
  const response = await app.fetch(new Request(`${origin}/api/auth/session`, { headers: { cookie: sessionCookie } }))
  return { response, body: (await response.json()) as { viewer: { role: string } | null; csrfToken: string | null } }
}

describe('google sign-in flow', () => {
  test('login redirects to Google with PKCE and binds the browser', async () => {
    const { app, state } = setup()
    const { login } = await beginLogin(app, state)
    expect(login.status).toBe(302)
    expect(login.headers.get('location')).toStartWith('https://accounts.google.com/')
    expect(login.headers.getSetCookie().join(';')).toContain('HttpOnly')
    expect(state.challenge.length).toBeGreaterThan(20)
  })

  test('completes sign-in, creates the admin, and sets security headers', async () => {
    const { app, state } = setup()
    const { callback, sessionCookie } = await signIn(app, state)
    expect(callback.status).toBe(302)
    expect(callback.headers.get('location')).toBe('/')
    expect(sessionCookie).toStartWith('murmur_session=')

    const { response, body } = await session(app, sessionCookie)
    expect(body.viewer?.role).toBe('admin')
    expect(body.csrfToken).toBeTruthy()
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'")
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  })

  test('rejects a callback whose state does not match the browser cookie', async () => {
    const { app, state } = setup()
    const begun = await beginLogin(app, state)
    const response = await app.fetch(
      new Request(`${origin}/auth/google/callback?code=abc&state=${begun.state}`, { headers: { cookie: 'murmur_oauth=forged' } })
    )
    expect(response.status).toBe(400)
  })

  test('a state can be used only once', async () => {
    const { app, state } = setup()
    const { begun } = await signIn(app, state)
    const replay = await app.fetch(
      new Request(`${origin}/auth/google/callback?code=abc&state=${begun.state}`, { headers: { cookie: begun.oauthCookie } })
    )
    expect(replay.status).toBe(400)
  })

  test('ignores an unsafe return_to', async () => {
    const { app, state } = setup()
    const begun = await beginLogin(app, state, '?return_to=//evil.test')
    const callback = await app.fetch(
      new Request(`${origin}/auth/google/callback?code=abc&state=${begun.state}`, { headers: { cookie: begun.oauthCookie } })
    )
    expect(callback.headers.get('location')).toBe('/')
  })

  test('logout needs a same-origin request and a valid csrf token', async () => {
    const { app, state } = setup()
    const { sessionCookie } = await signIn(app, state)
    const { body } = await session(app, sessionCookie)
    const csrf = body.csrfToken ?? ''
    const logout = (headers: Record<string, string>, token: string) =>
      app.fetch(new Request(`${origin}/auth/logout`, { method: 'POST', headers: { cookie: sessionCookie, ...headers }, body: new URLSearchParams({ csrf: token }) }))

    expect((await logout({ origin }, 'wrong')).status).toBe(403)
    expect((await logout({ origin: 'https://evil.test' }, csrf)).status).toBe(403)

    const ok = await logout({ origin }, csrf)
    expect(ok.status).toBe(303)
    expect((await session(app, sessionCookie)).body.viewer).toBeNull()
  })
})