import { seedWorld } from '../birds/seed.ts'
import type { Config } from '../runtime/config.ts'
import type { Logger } from '../runtime/log.ts'
import { backupDatabase } from './backup.ts'
import { openDatabase } from './database.ts'
import type { Db } from './database.ts'
import { migrations } from './migrations/index.ts'
import { migrate, migrationStatus } from './migrator.ts'

export async function prepareDatabase(config: Config, log: Logger): Promise<Db> {
  const existed = await Bun.file(config.databasePath).exists()
  const db = openDatabase(config.databasePath)
  const { pending } = migrationStatus(db, migrations)

  if (pending.length > 0 && existed) {
    const path = await backupDatabase(db, config.backupDir, { keep: config.backupKeep, prefix: 'murmur-premigrate' })
    log.info('pre-migration backup written', { path })
  }

  for (const migration of migrate(db, migrations)) {
    log.info('migration applied', { id: migration.id, name: migration.name })
  }

  const seeded = seedWorld(db)
  log.info(seeded.seeded ? 'world seeded' : 'world already seeded', { species: seeded.species })

  return db
}