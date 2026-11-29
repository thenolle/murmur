import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from './database.ts'

export interface BackupOptions {
  readonly keep: number
  readonly prefix?: string
  readonly now?: Date
}

export async function backupDatabase(db: Db, directory: string, options: BackupOptions): Promise<string> {
  const prefix = options.prefix ?? 'murmur'
  const stamp = (options.now ?? new Date()).toISOString().replace(/\D/g, '')
  await mkdir(directory, { recursive: true })
  const target = join(directory, `${prefix}-${stamp}.db`)
  db.run('VACUUM INTO ?', target)
  const pattern = new RegExp(`^${prefix}-\\d{17}\\.db$`)
  const files = (await readdir(directory)).filter((name) => pattern.test(name)).sort()
  for (const stale of files.slice(0, Math.max(0, files.length - options.keep))) await rm(join(directory, stale), { force: true })
  return target
}