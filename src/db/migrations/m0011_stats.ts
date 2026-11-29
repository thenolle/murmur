import type { Migration } from '../migrator.ts'

export const stats: Migration = {
  id: 11,
  name: 'stats',
  sql: `
CREATE TABLE user_stats (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
) STRICT, WITHOUT ROWID;
`
}