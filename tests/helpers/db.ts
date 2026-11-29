import { openDatabase } from '../../src/db/database.ts'
import type { Db } from '../../src/db/database.ts'
import { newId } from '../../src/db/ids.ts'
import { migrations } from '../../src/db/migrations/index.ts'
import { migrate } from '../../src/db/migrator.ts'
import { seedWorld } from '../../src/birds/seed.ts'
import { syncCatalog } from '../../src/avatars/catalog.ts'
import { completeOnboarding } from '../../src/birds/profiles.ts'
import { testManifest } from './art.ts'

export function memoryDb(): Db {
  const db = openDatabase(':memory:')
  migrate(db, migrations)
  return db
}

let counter = 0

export function seedUser(db: Db, role: 'user' | 'moderator' | 'admin' = 'user'): string {
  counter++
  const id = newId()
  db.run(
    'INSERT INTO users (id, google_sub_hash, email, role, created_at) VALUES (?, ?, ?, ?, ?)',
    id,
    `hash-${counter}-${id}`,
    `user${counter}-${id}@example.test`,
    role,
    Date.now()
  )
  return id
}

export function hatchedUser(db: Db, handle: string): string {
  const speciesId = db.get<{ id: string }>('SELECT id FROM species ORDER BY id LIMIT 1')?.id ?? ''
  const id = seedUser(db)
  completeOnboarding(db, id, { speciesId, name: handle, handle, locale: 'en' })
  return id
}

export function seedPost(db: Db, authorId: string, body = 'hello', kind = 'chirp'): string {
  const id = newId()
  db.run('INSERT INTO posts (id, author_id, kind, body, created_at) VALUES (?, ?, ?, ?, ?)', id, authorId, kind, body, Date.now())
  return id
}

export function seededDb(): Db {
  const db = memoryDb()
  seedWorld(db)
  syncCatalog(db, testManifest())
  return db
}