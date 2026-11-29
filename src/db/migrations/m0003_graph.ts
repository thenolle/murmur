import type { Migration } from '../migrator.ts'

export const graph: Migration = {
  id: 3,
  name: 'graph',
  sql: `
CREATE TABLE media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'ready', 'failed', 'removed')),
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  content_hash TEXT NOT NULL,
  phash TEXT,
  storage_key TEXT,
  variants TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(variants)),
  alt_text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  processed_at INTEGER
) STRICT;

CREATE INDEX media_owner ON media (owner_id, created_at DESC);
CREATE INDEX media_hash ON media (content_hash);
CREATE INDEX media_phash ON media (phash) WHERE phash IS NOT NULL;

CREATE TABLE follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'accepted' CHECK (status IN ('pending', 'accepted')),
  close INTEGER NOT NULL DEFAULT 0 CHECK (close IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id != followee_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX follows_followee ON follows (followee_id, status);

CREATE TABLE blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id != blocked_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX blocks_blocked ON blocks (blocked_id);

CREATE TABLE mutes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  muted_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, muted_id),
  CHECK (user_id != muted_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE muted_words (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phrase TEXT NOT NULL CHECK (length(phrase) BETWEEN 1 AND 80),
  whole_word INTEGER NOT NULL DEFAULT 0 CHECK (whole_word IN (0, 1)),
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, phrase)
) STRICT;

CREATE TABLE nests (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  region_id TEXT REFERENCES regions(id),
  species_id TEXT REFERENCES species(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'restricted', 'private')),
  avatar_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  banner_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
) STRICT;

CREATE INDEX nests_region ON nests (region_id);

CREATE TABLE nest_members (
  nest_id TEXT NOT NULL REFERENCES nests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'owner')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'banned')),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (nest_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX nest_members_user ON nest_members (user_id);

CREATE TABLE nest_rules (
  id TEXT PRIMARY KEY,
  nest_id TEXT NOT NULL REFERENCES nests(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  UNIQUE (nest_id, position)
) STRICT;
`
}