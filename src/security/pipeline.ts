import type { App } from '@gambrel/core'
import { sessionMiddleware } from '../auth/middleware.ts'
import { viewerOf } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import type { Config } from '../runtime/config.ts'
import { AppError, errorResponse } from '../runtime/errors.ts'
import type { Logger } from '../runtime/log.ts'
import { suspendedGuard } from '../moderation/guard.ts'
import { bodyLimit } from './body.ts'
import { cookieNames } from './cookies.ts'
import type { Keys } from './crypto.ts'
import { csrfProtection } from './csrf.ts'
import { securityHeaders } from './headers.ts'
import { withHeaders } from './http.ts'
import { clientIp } from './ip.ts'
import { RateLimiter, enforce } from './ratelimit.ts'
import type { Middleware } from './types.ts'

interface SecurityDeps {
  readonly config: Config
  readonly log: Logger
  readonly db: Db
  readonly keys: Keys
}

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

function requestLogger(log: Logger): Middleware {
  return async (context, next) => {
    const requestId = crypto.randomUUID()
    const started = performance.now()
    const response = await next()
    log.info('request', {
      requestId,
      method: context.method,
      path: context.url.pathname,
      status: response.status,
      user: viewerOf(context.request)?.user.id ?? null,
      ms: Number((performance.now() - started).toFixed(1))
    })
    return withHeaders(response, (headers) => headers.set('x-request-id', requestId))
  }
}

function errorBoundary(config: Config, log: Logger): Middleware {
  return async (context, next) => {
    try {
      return await next()
    } catch (error) {
      if (!(error instanceof AppError)) log.error('unhandled', { path: context.url.pathname, error })
      return errorResponse(error, config.development)
    }
  }
}

export function installSecurity(app: App, deps: SecurityDeps): App {
  const { config, log, db, keys } = deps
  const secure = config.origin.startsWith('https:')
  const globalLimit = new RateLimiter(600, 60_000)
  const authLimit = new RateLimiter(20, 60_000)
  const writeLimit = new RateLimiter(120, 60_000)
  const ipOf = (request: Request): string => clientIp(request, config.trustProxy)

  const byIp: Middleware = (context, next) => {
    const path = context.url.pathname
    if (path.startsWith('/assets/') || path.startsWith('/art/')) return next()
    const ip = ipOf(context.request)
    enforce(globalLimit, `g:${ip}`)
    if (path.startsWith('/auth/')) enforce(authLimit, `a:${ip}`)
    return next()
  }

  const byUser: Middleware = (context, next) => {
    if (!safeMethods.has(context.method)) {
      const viewer = viewerOf(context.request)
      enforce(writeLimit, `w:${viewer?.user.id ?? ipOf(context.request)}`)
    }
    return next()
  }

  return app
    .use(requestLogger(log))
    .use(securityHeaders(config))
    .use(errorBoundary(config, log))
    .use(byIp)
    .use(bodyLimit([{ prefix: '/media/upload', max: 64 * 1024 * 1024 }], 64 * 1024))
    .use(sessionMiddleware({ db, keys, names: cookieNames(config.origin), secure }))
    .use(suspendedGuard)
    .use(csrfProtection(config.origin))
    .use(byUser)
}