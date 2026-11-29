import { Database as SqliteDatabase } from 'bun:sqlite'
import type { SQLQueryBindings } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export type Binding = SQLQueryBindings

export class Db {
  readonly raw: SqliteDatabase
  private depth = 0

  constructor(raw: SqliteDatabase) {
    this.raw = raw
  }

  all<T>(sql: string, ...params: Binding[]): T[] {
    return this.raw.query<T, Binding[]>(sql).all(...params)
  }

  get<T>(sql: string, ...params: Binding[]): T | null {
    return this.raw.query<T, Binding[]>(sql).get(...params)
  }

  run(sql: string, ...params: Binding[]): { changes: number } {
    const result = this.raw.query<unknown, Binding[]>(sql).run(...params)
    return { changes: result.changes }
  }

  exec(sql: string): void {
    this.raw.run(sql)
  }

  transaction<T>(fn: (db: Db) => T): T {
    const wrapped = this.raw.transaction(() => fn(this))
    const outermost = this.depth === 0
    this.depth++
    try {
      return outermost ? wrapped.immediate() : wrapped()
    } finally {
      this.depth--
    }
  }

  close(): void {
    this.raw.close()
  }
}

export function openDatabase(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const raw = new SqliteDatabase(path, { create: true, strict: true })
  raw.run('PRAGMA journal_mode = WAL')
  raw.run('PRAGMA synchronous = NORMAL')
  raw.run('PRAGMA foreign_keys = ON')
  raw.run('PRAGMA busy_timeout = 5000')
  raw.run('PRAGMA temp_store = MEMORY')
  raw.run('PRAGMA cache_size = -65536')
  return new Db(raw)
}