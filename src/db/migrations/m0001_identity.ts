import type { Migration } from '../migrator.ts'

export const identity: Migration = {
  id: 1,
  name: 'identity',
  sql: `
CREATE TABLE regions (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_key TEXT NOT NULL,
  biome TEXT NOT NULL,
  map_x REAL NOT NULL,
  map_y REAL NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE species (
  id TEXT PRIMARY KEY,
  scientific_name TEXT NOT NULL UNIQUE,
  family TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  roster_size INTEGER NOT NULL DEFAULT 1000 CHECK (roster_size > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'hidden')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE species_translations (
  species_id TEXT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  locale TEXT NOT NULL,
  common_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (species_id, locale)
) STRICT;

CREATE TABLE species_regions (
  species_id TEXT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  region_id TEXT NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  presence TEXT NOT NULL CHECK (presence IN ('resident', 'breeding', 'wintering', 'passage')),
  PRIMARY KEY (species_id, region_id, presence)
) STRICT;

CREATE TABLE bird_names (
  id INTEGER PRIMARY KEY,
  species_id TEXT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  UNIQUE (species_id, name)
) STRICT;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0, 1)),
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  status TEXT NOT NULL DEFAULT 'onboarding' CHECK (status IN ('onboarding', 'active', 'suspended', 'banned', 'deleted')),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  deleted_at INTEGER
) STRICT;

CREATE UNIQUE INDEX users_single_admin ON users (role) WHERE role = 'admin';

CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(handle) BETWEEN 3 AND 24),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  species_id TEXT NOT NULL REFERENCES species(id),
  bird_index INTEGER NOT NULL CHECK (bird_index >= 0),
  bird_seed TEXT NOT NULL,
  species_changed INTEGER NOT NULL DEFAULT 0 CHECK (species_changed IN (0, 1)),
  rebirth_count INTEGER NOT NULL DEFAULT 0 CHECK (rebirth_count >= 0),
  bio TEXT NOT NULL DEFAULT '' CHECK (length(bio) <= 500),
  locale TEXT NOT NULL DEFAULT 'en',
  region_id TEXT REFERENCES regions(id),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'flock', 'private')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE INDEX profiles_species ON profiles (species_id);
CREATE INDEX profiles_region ON profiles (region_id);
CREATE INDEX profiles_display_name ON profiles (display_name COLLATE NOCASE);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  ip_hash TEXT,
  user_agent TEXT
) STRICT;

CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  return_to TEXT NOT NULL DEFAULT '/',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE privacy_settings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
) STRICT, WITHOUT ROWID;

CREATE TABLE preferences (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
) STRICT, WITHOUT ROWID;

CREATE TABLE species_proposals (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('correction', 'addition', 'name', 'translation')),
  species_id TEXT REFERENCES species(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected', 'withdrawn')),
  reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  review_note TEXT,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
) STRICT;

CREATE INDEX species_proposals_status ON species_proposals (status, created_at);

CREATE TABLE species_proposal_votes (
  proposal_id TEXT NOT NULL REFERENCES species_proposals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vote INTEGER NOT NULL CHECK (vote IN (-1, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (proposal_id, user_id)
) STRICT, WITHOUT ROWID;
`
}