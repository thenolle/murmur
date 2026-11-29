import type { Config } from '../runtime/config.ts'
import { withHeaders } from './http.ts'
import type { Middleware } from './types.ts'

export function contentSecurityPolicy(origin: string): string {
  const url = new URL(origin)
  const secure = url.protocol === 'https:'
  const socket = `${secure ? 'wss' : 'ws'}://${url.host}`
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    `connect-src 'self' ${socket}`,
    "font-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(secure ? ['upgrade-insecure-requests'] : [])
  ].join('; ')
}

export function securityHeaders(config: Config): Middleware {
  const csp = contentSecurityPolicy(config.origin)
  const secure = config.origin.startsWith('https:')
  return async (context, next) => {
    const response = await next()
    const path = context.url.pathname
    return withHeaders(response, (headers) => {
      const set = (name: string, value: string): void => {
        if (!headers.has(name)) headers.set(name, value)
      }
      set('content-security-policy', csp)
      set('x-content-type-options', 'nosniff')
      set('x-frame-options', 'DENY')
      set('referrer-policy', 'strict-origin-when-cross-origin')
      set('permissions-policy', 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()')
      set('cross-origin-opener-policy', 'same-origin')
      set('cross-origin-resource-policy', 'same-origin')
      if (secure) set('strict-transport-security', 'max-age=31536000; includeSubDomains')
      if (path.startsWith('/api/') || path.startsWith('/auth/')) set('cache-control', 'no-store')
      else if ((headers.get('content-type') ?? '').startsWith('text/html')) set('cache-control', 'private, no-cache')
    })
  }
}