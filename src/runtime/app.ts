import { staticFiles } from '@gambrel/bun'
import { createApp, json } from '@gambrel/core'
import type { App, Context } from '@gambrel/core'
import { createDocumentHandler } from '@gambrel/ssr'
import { components, hooks, routes } from '../../.gambrel/manifest.server.ts'
import { createArtStore } from '../art/scan.ts'
import { syncCatalog } from '../avatars/catalog.ts'
import { registerAvatarRoutes } from '../avatars/routes.ts'
import { registerAuthRoutes } from '../auth/routes.ts'
import { registerBirdRoutes } from '../birds/routes.ts'
import { registerWorldRoutes } from '../world/routes.ts'
import { registerEconomyRoutes } from '../economy/routes.ts'
import { registerEventRoutes } from '../events/routes.ts'
import { registerNestRoutes } from '../nests/routes.ts'
import { registerRegionRoutes } from '../regions/routes.ts'
import { registerSpeciesRoutes } from '../species/routes.ts'
import type { Db } from '../db/database.ts'
import { registerMediaRoutes } from '../media/routes.ts'
import { registerMessageRoutes } from '../messages/routes.ts'
import { registerModerationRoutes } from '../moderation/routes.ts'
import { registerMinigameRoutes } from '../minigames/routes.ts'
import { registerNotificationRoutes } from '../notifications/routes.ts'
import { registerPushRoutes } from '../push/routes.ts'
import { registerRealtimeRoutes } from '../realtime/routes.ts'
import { createKeys } from '../security/crypto.ts'
import { installSecurity } from '../security/pipeline.ts'
import { brand } from '../shared/brand.ts'
import { registerPostRoutes } from '../posts/routes.ts'
import { registerListRoutes } from '../lists/routes.ts'
import { registerSocialRoutes } from '../social/routes.ts'
import { registerStoryRoutes } from '../stories/routes.ts'
import type { Config } from './config.ts'
import { AppError, errorResponse } from './errors.ts'
import type { Logger } from './log.ts'
import { setServices } from './services.ts'
import { createMediaWorker } from '../media/service.ts'

export function createApplication(config: Config, log: Logger, db: Db): App {
  const documents = createDocumentHandler<Context>({
    routes,
    components,
    hooks,
    entry: '/assets/client.js',
    development: config.development
  })
  const keys = createKeys(config.auth.secret, config.auth.identitySecret)
  const art = createArtStore(config.artDir, config.development ? 1000 : null, (manifest) => {
    log.info('catalog synced', syncCatalog(db, manifest))
    for (const problem of manifest.problems) log.warn('art problem', { problem })
  })
  const media = createMediaWorker(db, config.mediaDir, log)
  media.resume()
  setServices({ config, log, db, keys, art, media })
  const app = createApp({ development: config.development })

  installSecurity(app, { config, log, db, keys })
  app.use(staticFiles({ directory: config.clientDir, prefix: '/assets' }))
  app.use(staticFiles({ directory: config.artDir, prefix: '/art' }))
  registerAuthRoutes(app, { config, log, db, keys })
  registerBirdRoutes(app, { db })
  registerWorldRoutes(app, { db })
  registerEconomyRoutes(app, { db })
  registerEventRoutes(app, { db })
  registerNestRoutes(app, { db })
  registerRegionRoutes(app, { db })
  registerSpeciesRoutes(app, { db })
  registerAvatarRoutes(app, { db, art })
  registerSocialRoutes(app, { db, mediaDir: config.mediaDir })
  registerStoryRoutes(app, { db, mediaDir: config.mediaDir })
  registerPostRoutes(app, { db, mediaDir: config.mediaDir })
  registerMediaRoutes(app, { db, dir: config.mediaDir, worker: media })
  registerMinigameRoutes(app, { db })
  registerNotificationRoutes(app, { db })
  registerPushRoutes(app, { db, vapid: config.vapid, clientDir: config.clientDir })
  registerRealtimeRoutes(app, { db })
  registerListRoutes(app, { db })
  registerMessageRoutes(app, { db, mediaDir: config.mediaDir })
  registerModerationRoutes(app, { db, mediaDir: config.mediaDir })

  return app
    .get('/api/health', () => {
      const schema = db.get<{ version: number | null }>('SELECT MAX(id) AS version FROM _migrations')
      return json({ ok: true, name: brand.name, env: config.env, schema: schema?.version ?? 0 })
    })
    .notFound((context) => {
      if (context.url.pathname.startsWith('/api/') || context.url.pathname.startsWith('/auth/')) {
        return errorResponse(new AppError('not_found', 'No such endpoint'), false)
      }
      return documents.handle(context.request, context)
    })
    .onError((error, context) => {
      log.error('unhandled', { path: context.url.pathname, error })
      return errorResponse(error, config.development)
    })
}