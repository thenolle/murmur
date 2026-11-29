import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backupDatabase } from '../../src/db/backup.ts'
import { openDatabase } from '../../src/db/database.ts'
import { migrations } from '../../src/db/migrations/index.ts'
import { migrate } from '../../src/db/migrator.ts'

let directory = ''

afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true })
})

describe('backup', () => {
  test('writes a restorable copy and rotates old ones', async () => {
    directory = await mkdtemp(join(tmpdir(), 'murmur-'))
    const db = openDatabase(join(directory, 'live.db'))
    migrate(db, migrations)

    let last = ''
    for (let day = 1; day <= 4; day++) {
      last = await backupDatabase(db, join(directory, 'backups'), { keep: 2, now: new Date(Date.UTC(2026, 10, day)) })
    }
    expect(await readdir(join(directory, 'backups'))).toHaveLength(2)

    const copy = openDatabase(last)
    expect(copy.all('SELECT id FROM _migrations')).toHaveLength(migrations.length)
    copy.close()
    db.close()
  })
})