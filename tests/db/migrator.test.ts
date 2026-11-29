import { describe, expect, test } from 'bun:test'
import { openDatabase } from '../../src/db/database.ts'
import { migrations } from '../../src/db/migrations/index.ts'
import { MigrationError, migrate, migrationStatus } from '../../src/db/migrator.ts'
import type { Migration } from '../../src/db/migrator.ts'

const one: Migration = { id: 1, name: 'one', sql: 'CREATE TABLE a (x INTEGER) STRICT' }
const two: Migration = { id: 2, name: 'two', sql: 'CREATE TABLE b (x INTEGER) STRICT' }

describe('migrator', () => {
  test('applies every real migration, then nothing', () => {
    const db = openDatabase(':memory:')
    expect(migrate(db, migrations)).toHaveLength(migrations.length)
    expect(migrate(db, migrations)).toHaveLength(0)
    expect(migrationStatus(db, migrations).pending).toHaveLength(0)
  })

  test('detects an edited migration', () => {
    const db = openDatabase(':memory:')
    migrate(db, [one])
    expect(() => migrate(db, [{ ...one, sql: 'CREATE TABLE a (y INTEGER) STRICT' }])).toThrow(MigrationError)
  })

  test('detects migrations the code does not know', () => {
    const db = openDatabase(':memory:')
    migrate(db, [one, two])
    expect(() => migrate(db, [one])).toThrow(MigrationError)
  })

  test('rejects gaps in ids', () => {
    const db = openDatabase(':memory:')
    expect(() => migrate(db, [one, { ...two, id: 3 }])).toThrow(MigrationError)
  })

  test('rolls back a failing migration completely', () => {
    const db = openDatabase(':memory:')
    migrate(db, [one])
    const broken: Migration = { id: 2, name: 'broken', sql: 'CREATE TABLE c (x INTEGER); CREATE TABLE c (x INTEGER);' }
    expect(() => migrate(db, [one, broken])).toThrow()
    expect(db.get('SELECT name FROM sqlite_master WHERE name = ?', 'c')).toBeNull()
    expect(db.all('SELECT id FROM _migrations')).toHaveLength(1)
  })
})