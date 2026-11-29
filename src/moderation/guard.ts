import { viewerOf } from '../auth/viewer.ts'
import { AppError } from '../runtime/errors.ts'
import type { Middleware } from '../security/types.ts'

const safe = new Set(['GET', 'HEAD', 'OPTIONS'])

export const suspendedGuard: Middleware = (context, next) => {
  const path = context.url.pathname
  if (!safe.has(context.method) && !path.startsWith('/auth/') && path !== '/appeals/create' && viewerOf(context.request)?.user.status === 'suspended') {
    throw new AppError('forbidden', 'Your account is suspended. You can still read and appeal.')
  }
  return next()
}