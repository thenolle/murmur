import type { Db } from './database.ts'

export interface Migration {
  readonly id: number
  readonly name: string
  readonly sql: string
}

export class MigrationError extends Error {
  readonly problems: readonly string[]

  constructor(problems: readonly string[]) {
    super(`Migration problems:\n- ${problems.join('\n- ')}`)
    this.name = 'MigrationError'
    this.problems = problems
  }
}

interface AppliedRow {
  id: number
  name: string
  checksum: string
  applied_at: number
}

export interface MigrationStatus {
  readonly applied: readonly AppliedRow[]
  readonly pending: readonly Migration[]
}

export function checksum(sql: string): string {
  return new Bun.CryptoHasher('sha256').update(sql).digest('hex')
}

function ensureTable(db: Db): void {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    checksum TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  ) STRICT`)
}

export function migrationStatus(db: Db, migrations: readonly Migration[]): MigrationStatus {
  ensureTable(db)
  const problems: string[] = []
  migrations.forEach((migration, index) => {
    if (migration.id !== index + 1) problems.push(`Migration "${migration.name}" has id ${migration.id}, expected ${index + 1}`)
  })
  const applied = db.all<AppliedRow>('SELECT id, name, checksum, applied_at FROM _migrations ORDER BY id')
  const known = new Map(migrations.map((migration) => [migration.id, migration]))
  for (const row of applied) {
    const migration = known.get(row.id)
    if (!migration) problems.push(`Database has migration ${row.id} (${row.name}) that this code does not know`)
    else if (migration.name !== row.name) problems.push(`Migration ${row.id} was applied as "${row.name}" but is now named "${migration.name}"`)
    else if (checksum(migration.sql) !== row.checksum) problems.push(`Migration ${row.id} (${row.name}) was edited after being applied`)
  }
  if (problems.length > 0) throw new MigrationError(problems)
  const appliedIds = new Set(applied.map((row) => row.id))
  return { applied, pending: migrations.filter((migration) => !appliedIds.has(migration.id)) }
}

export function migrate(db: Db, migrations: readonly Migration[], now: number = Date.now()): readonly Migration[] {
  const { pending } = migrationStatus(db, migrations)
  for (const migration of pending) {
    db.transaction((tx) => {
      tx.exec(migration.sql)
      tx.run(
        'INSERT INTO _migrations (id, name, checksum, applied_at) VALUES (?, ?, ?, ?)',
        migration.id,
        migration.name,
        checksum(migration.sql),
        now
      )
    })
  }
  return pending
}