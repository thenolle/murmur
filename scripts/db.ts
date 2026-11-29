import { rm } from 'node:fs/promises'
import { backupDatabase } from '../src/db/backup.ts'
import { openDatabase } from '../src/db/database.ts'
import { migrations } from '../src/db/migrations/index.ts'
import { migrate, migrationStatus } from '../src/db/migrator.ts'
import { loadConfig } from '../src/runtime/config.ts'

const config = loadConfig()
const command = Bun.argv[2]

async function removeDatabaseFiles(): Promise<void> {
  for (const suffix of ['', '-wal', '-shm']) await rm(`${config.databasePath}${suffix}`, { force: true })
}

switch (command) {
  case 'migrate': {
    const db = openDatabase(config.databasePath)
    const applied = migrate(db, migrations)
    console.log(applied.length > 0 ? `Applied: ${applied.map((m) => `${m.id}_${m.name}`).join(', ')}` : 'Up to date')
    db.close()
    break
  }
  case 'status': {
    const db = openDatabase(config.databasePath)
    const { applied, pending } = migrationStatus(db, migrations)
    console.log(`Applied: ${applied.length}, pending: ${pending.length}`)
    for (const migration of pending) console.log(`  pending ${migration.id}_${migration.name}`)
    db.close()
    break
  }
  case 'backup': {
    const db = openDatabase(config.databasePath)
    console.log(await backupDatabase(db, config.backupDir, { keep: config.backupKeep }))
    db.close()
    break
  }
  case 'reset': {
    if (config.env === 'production') {
      console.error('Refusing to reset a production database. Set NODE_ENV=development.')
      process.exit(1)
    }
    await removeDatabaseFiles()
    const db = openDatabase(config.databasePath)
    migrate(db, migrations)
    console.log(`Fresh database at ${config.databasePath}`)
    db.close()
    break
  }
  default:
    console.error('Usage: bun run scripts/db.ts <migrate|status|backup|reset>')
    process.exit(1)
}