import { json } from '@gambrel/core'
import type { App } from '@gambrel/core'
import type { Db } from '../db/database.ts'
import { audit } from '../runtime/audit.ts'
import type { Config } from '../runtime/config.ts'
import { AppError } from '../runtime/errors.ts'
import type { Logger } from '../runtime/log.ts'
import { clearCookie, cookieNames, parseCookies, serializeCookie } from '../security/cookies.ts'
import { hashIp, randomToken, safeEqual } from '../security/crypto.ts'
import type { Keys } from '../security/crypto.ts'
import { clientIp } from '../security/ip.ts'
import { buildAuthorizationUrl, exchangeCode, parseIdToken } from './google.ts'
import type { Fetcher } from './google.ts'
import { redirectTo, safeReturnTo } from './http.ts'
import { createSession, revokeSession, revokeUserSessions } from './sessions.ts'
import { signInWithGoogle } from './users.ts'
import { viewerOf } from './viewer.ts'

export interface AuthDeps {
  readonly config: Config
  readonly log: Logger
  readonly db: Db
  readonly keys: Keys
  readonly fetch?: Fetcher
}

interface StateRow {
  code_verifier: string
  nonce: string
  return_to: string
  expires_at: number
}

const STATE_TTL_MS = 600_000

export function registerAuthRoutes(app: App, deps: AuthDeps): App {
  const { config, log, db, keys } = deps
  const names = cookieNames(config.origin)
  const secure = config.origin.startsWith('https:')
  const doFetch: Fetcher = deps.fetch ?? ((input, init) => fetch(input, init))
  const expired = (): AppError => new AppError('bad_request', 'Your sign-in attempt expired. Please try again.')

  return app
    .get('/auth/google/login', (context) => {
      const google = config.auth.google
      if (!google) throw new AppError('unavailable', 'Google sign-in is not configured on this server')
      const now = Date.now()
      const state = randomToken(32)
      const nonce = randomToken(32)
      const verifier = randomToken(48)
      db.run(
        'INSERT INTO oauth_states (state, code_verifier, nonce, return_to, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
        state,
        verifier,
        nonce,
        safeReturnTo(context.url.searchParams.get('return_to')),
        now,
        now + STATE_TTL_MS
      )
      const location = buildAuthorizationUrl(google.clientId, config.auth.redirectUri, { state, nonce, verifier })
      const cookie = serializeCookie(names.oauth, state, { maxAge: STATE_TTL_MS / 1000, secure, httpOnly: true, sameSite: 'Lax' })
      return redirectTo(location, [cookie])
    })

    .get('/auth/google/callback', async (context) => {
      const google = config.auth.google
      if (!google) throw new AppError('unavailable', 'Google sign-in is not configured on this server')
      const now = Date.now()
      const params = context.url.searchParams
      const state = params.get('state') ?? ''
      const cookieState = parseCookies(context.request.headers.get('cookie')).get(names.oauth) ?? ''
      if (state.length === 0 || !safeEqual(state, cookieState)) throw expired()

      const row = db.get<StateRow>(
        'DELETE FROM oauth_states WHERE state = ? RETURNING code_verifier, nonce, return_to, expires_at',
        state
      )
      if (!row || row.expires_at < now) throw expired()

      const clearOauth = clearCookie(names.oauth, secure)
      if (params.get('error') !== null) return redirectTo('/', [clearOauth])
      const code = params.get('code')
      if (!code) throw new AppError('bad_request', 'Missing authorization code')

      const idToken = await exchangeCode(google, config.auth.redirectUri, code, row.code_verifier, doFetch)
      const claims = parseIdToken(idToken, google.clientId, row.nonce, now)
      const { user, created } = signInWithGoogle(db, keys, config.auth.adminEmail, claims, now)

      const ipHash = hashIp(keys, clientIp(context.request, config.trustProxy))
      const session = createSession(
        db,
        user.id,
        { ipHash, userAgent: context.request.headers.get('user-agent') },
        now
      )
      audit(db, { actorId: user.id, action: created ? 'auth.sign_up' : 'auth.sign_in', ipHash }, now)
      log.info('signed in', { userId: user.id, created })

      const sessionCookie = serializeCookie(names.session, session.token, {
        maxAge: Math.floor((session.expiresAt - now) / 1000),
        secure,
        httpOnly: true,
        sameSite: 'Lax'
      })
      return redirectTo(safeReturnTo(row.return_to), [sessionCookie, clearOauth])
    })

    .post('/auth/logout', (context) => {
      const viewer = viewerOf(context.request)
      if (viewer) {
        revokeSession(db, viewer.sessionId)
        audit(db, { actorId: viewer.user.id, action: 'auth.sign_out' })
      }
      return redirectTo('/', [clearCookie(names.session, secure)], 303)
    })

    .post('/auth/logout-all', (context) => {
      const viewer = viewerOf(context.request)
      if (viewer) {
        const revoked = revokeUserSessions(db, viewer.user.id)
        audit(db, { actorId: viewer.user.id, action: 'auth.sign_out_all', data: { revoked } })
      }
      return redirectTo('/', [clearCookie(names.session, secure)], 303)
    })

    .get('/api/auth/session', (context) => {
      const viewer = viewerOf(context.request)
      if (!viewer) return json({ viewer: null, csrfToken: null })
      const { id, email, role, status } = viewer.user
      return json({ viewer: { id, email, role, status }, csrfToken: viewer.csrfToken })
    })
}