import { join } from 'node:path'
import { json } from '@gambrel/core'
import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import type { Config } from '../runtime/config.ts'
import { AppError } from '../runtime/errors.ts'
import { v } from '../runtime/validate.ts'
import { readBody } from '../security/body.ts'
import { latestNotice, subscribe, unsubscribe } from './service.ts'

const subscription = v.object({ endpoint: v.string({ min: 10, max: 500 }), p256dh: v.string({ min: 1, max: 200 }), auth: v.string({ min: 1, max: 100 }) })
const removal = v.object({ endpoint: v.string({ min: 10, max: 500 }) })

export function registerPushRoutes(app: App, deps: { readonly db: Db; readonly vapid: Config['vapid']; readonly clientDir: string }): App {
  const { db, vapid, clientDir } = deps
  const configured = () => {
    if (vapid === null) throw new AppError('unavailable', 'Push notifications are not configured on this server')
    return vapid
  }

  return app
    .get('/sw.js', async () => {
      const file = Bun.file(join(clientDir, 'sw.js'))
      if (!(await file.exists())) throw new AppError('not_found', 'Not found')
      return new Response(file, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'service-worker-allowed': '/' } })
    })
    .get('/api/push/key', () => json({ publicKey: configured().publicKey }))
    .get('/api/push/latest', (context) => json(latestNotice(db, requireViewer(context.request).user.id)))
    .post('/api/push/subscribe', async (context) => {
      const viewer = requireViewer(context.request)
      configured()
      subscribe(db, viewer.user.id, await readBody(context.request, subscription, 2048))
      return json({ ok: true })
    })
    .post('/api/push/unsubscribe', async (context) => {
      const viewer = requireViewer(context.request)
      unsubscribe(db, viewer.user.id, (await readBody(context.request, removal, 1024)).endpoint)
      return json({ ok: true })
    })
}