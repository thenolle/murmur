import { serve } from '@gambrel/bun'
import { syncEconomy } from './economy/catalog.ts'
import { purgeExpired } from './auth/sessions.ts'
import { purgeNotifications } from './notifications/inbox.ts'
import { backupDatabase } from './db/backup.ts'
import { prepareDatabase } from './db/prepare.ts'
import { purgeOrphans } from './media/service.ts'
import { removeMedia } from './media/store.ts'
import { createApplication } from './runtime/app.ts'
import { loadConfig } from './runtime/config.ts'
import { createLogger } from './runtime/log.ts'
import { archiveExpired, sweepArchive } from './stories/service.ts'
import { advanceEvents } from './events/service.ts'
import { advanceJourneys } from './world/seasons.ts'
import { syncMinigames } from './minigames/games.ts'
import { expireRuns } from './minigames/service.ts'
import { expireSanctions } from './moderation/actions.ts'
import { pollCounts } from './realtime/live.ts'
import { pushDue } from './push/service.ts'

const config = loadConfig()
const log = createLogger(config.logLevel, config.development)

if (config.development && !config.auth.google) {
  log.warn('Google sign-in is not configured; /auth/google/login will answer 503')
}

const db = await prepareDatabase(config, log)
syncEconomy(db)
syncMinigames(db)
const server = serve(createApplication(config, log, db), { port: config.port, development: config.development })

log.info('murmur listening', { url: server.url.href, env: config.env })

const purge = (): void => {
  const notices = purgeNotifications(db)
  if (notices > 0) log.info('purged old notifications', { notices })
  const removed = purgeExpired(db)
  if (removed.sessions + removed.oauthStates > 0) log.info('purged expired auth rows', removed)
  advanceEvents(db)
  advanceJourneys(db)
  expireSanctions(db)
  expireRuns(db)
  archiveExpired(db)
  void removeMedia(config.mediaDir, sweepArchive(db))
  void purgeOrphans(db, config.mediaDir).then((count) => {
    if (count > 0) log.info('purged unused uploads', { count })
  })
}
purge()
const purger = setInterval(purge, 3_600_000)

const backups = setInterval(() => {
  backupDatabase(db, config.backupDir, { keep: config.backupKeep })
    .then((path) => log.info('backup written', { path }))
    .catch((error: unknown) => log.error('backup failed', { error }))
}, config.backupIntervalHours * 3_600_000)

const live = setInterval(() => pollCounts(db), 3_000)

const vapid = config.vapid
let pushedUntil = Date.now()
const pushes = vapid === null ? null : setInterval(() => {
  const since = pushedUntil
  pushedUntil = Date.now()
  void pushDue(db, vapid, since).catch((error: unknown) => log.error('push failed', { error }))
}, 15_000)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    log.info('shutting down', { signal })
    clearInterval(backups)
    clearInterval(purger)
    clearInterval(live)
    if (pushes !== null) clearInterval(pushes)
    await server.stop()
    db.close()
    process.exit(0)
  })
}