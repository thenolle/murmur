import type { Db } from '../db/database.ts'
import { clearCookie, parseCookies, serializeCookie } from '../security/cookies.ts'
import type { CookieNames } from '../security/cookies.ts'
import type { Keys } from '../security/crypto.ts'
import { csrfToken } from '../security/csrf.ts'
import { withHeaders } from '../security/http.ts'
import type { Middleware } from '../security/types.ts'
import { findSession } from './sessions.ts'
import { setViewer } from './viewer.ts'

export interface SessionDeps {
  readonly db: Db
  readonly keys: Keys
  readonly names: CookieNames
  readonly secure: boolean
}

export function sessionMiddleware(deps: SessionDeps): Middleware {
  const { db, keys, names, secure } = deps
  return async (context, next) => {
    const path = context.url.pathname
    if (path.startsWith('/assets/') || path.startsWith('/art/')) return next()

    const token = parseCookies(context.request.headers.get('cookie')).get(names.session)
    const found = token ? findSession(db, token) : null
    setViewer(
      context.request,
      found ? { sessionId: found.id, csrfToken: csrfToken(keys, found.id), user: found.user } : null
    )

    const response = await next()

    if (token && found?.refreshed) {
      const maxAge = Math.floor((found.expiresAt - Date.now()) / 1000)
      return withHeaders(response, (headers) => {
        headers.append('set-cookie', serializeCookie(names.session, token, { maxAge, secure, httpOnly: true, sameSite: 'Lax' }))
      })
    }
    if (token && !found) {
      return withHeaders(response, (headers) => {
        headers.append('set-cookie', clearCookie(names.session, secure))
      })
    }
    return response
  }
}