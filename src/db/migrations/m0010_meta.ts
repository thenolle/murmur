import type { Migration } from '../migrator.ts'

export const meta: Migration = {
  id: 10,
  name: 'meta',
  sql: `
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
`
}