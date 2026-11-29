import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'
import { counts } from './live.ts'
import { openStream } from './stream.ts'

export function registerRealtimeRoutes(app: App, deps: { readonly db: Db }): App {
  return app.get('/api/stream', (context) => {
    const viewer = requireViewer(context.request)
    const response = openStream(viewer.user.id, context.request.signal, [['unread', counts(deps.db, viewer.user.id)]])
    if (response === null) throw new AppError('rate_limited', 'Too many open connections')
    return response
  })
}