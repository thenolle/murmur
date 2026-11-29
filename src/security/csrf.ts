import { readCapped } from './body.ts'
import { AppError } from '../runtime/errors.ts'
import { viewerOf } from '../auth/viewer.ts'
import { hmacHex, safeEqual } from './crypto.ts'
import type { Keys } from './crypto.ts'
import type { Middleware } from './types.ts'

export function csrfToken(keys: Keys, sessionId: string): string {
  return hmacHex(keys.csrf, sessionId)
}

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

export function csrfProtection(origin: string): Middleware {
  return async (context, next) => {
    if (safeMethods.has(context.method)) return next()
    const request = context.request

    const sentOrigin = request.headers.get('origin')
    if (sentOrigin !== null) {
      if (sentOrigin !== origin) throw new AppError('forbidden', 'Cross-site request blocked')
    } else {
      const site = request.headers.get('sec-fetch-site')
      if (site !== null && site !== 'same-origin' && site !== 'none') throw new AppError('forbidden', 'Cross-site request blocked')
    }

    const viewer = viewerOf(request)
    if (!viewer) return next()

    const type = (request.headers.get('content-type') ?? '').toLowerCase()
    let token = request.headers.get('x-csrf-token')
    if (token === null && type.startsWith('application/x-www-form-urlencoded')) {
      const bytes = await readCapped(request.clone(), 65_536)
      token = new URLSearchParams(new TextDecoder().decode(bytes)).get('csrf')
    }
    if (token === null && type.startsWith('multipart/form-data')) token = context.url.searchParams.get('csrf')
    if (token === null || !safeEqual(token, viewer.csrfToken)) throw new AppError('forbidden', 'Invalid CSRF token')
    return next()
  }
}