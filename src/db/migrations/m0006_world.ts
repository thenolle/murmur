import type { Migration } from '../migrator.ts'

export const world: Migration = {
  id: 6,
  name: 'world',
  sql: `
CREATE TABLE seasons (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('spring_migration', 'breeding', 'autumn_migration', 'winter')),
  name_key TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  config TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  CHECK (ends_at > starts_at)
) STRICT;

CREATE INDEX seasons_window ON seasons (starts_at, ends_at);

CREATE TABLE migration_routes (
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  species_id TEXT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  from_region_id TEXT NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  to_region_id TEXT NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  PRIMARY KEY (season_id, species_id, from_region_id),
  CHECK (from_region_id != to_region_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE journeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  from_region_id TEXT NOT NULL REFERENCES regions(id),
  to_region_id TEXT NOT NULL REFERENCES regions(id),
  departs_at INTEGER NOT NULL,
  arrives_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'flying', 'arrived', 'skipped')),
  UNIQUE (user_id, season_id)
) STRICT;

CREATE INDEX journeys_due ON journeys (status, arrives_at);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('official', 'community', 'seasonal')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
  description TEXT NOT NULL DEFAULT '',
  region_id TEXT REFERENCES regions(id),
  nest_id TEXT REFERENCES nests(id) ON DELETE CASCADE,
  host_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
  reward TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(reward)),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('draft', 'scheduled', 'live', 'ended', 'cancelled')),
  created_at INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
) STRICT;

CREATE INDEX events_start ON events (starts_at) WHERE status IN ('scheduled', 'live');

CREATE TABLE event_rsvps (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'going' CHECK (status IN ('going', 'interested', 'waitlist')),
  checked_in_at INTEGER,
  rewarded_at INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX event_rsvps_user ON event_rsvps (user_id);

CREATE TABLE quests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('daily', 'weekly', 'seasonal', 'story')),
  name_key TEXT NOT NULL,
  rule TEXT NOT NULL CHECK (json_valid(rule)),
  reward TEXT NOT NULL CHECK (json_valid(reward)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE user_quests (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quest_id TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  period_key TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  completed_at INTEGER,
  claimed_at INTEGER,
  PRIMARY KEY (user_id, quest_id, period_key)
) STRICT, WITHOUT ROWID;

CREATE TABLE achievements (
  id TEXT PRIMARY KEY,
  name_key TEXT NOT NULL,
  rule TEXT NOT NULL CHECK (json_valid(rule)),
  reward TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(reward)),
  secret INTEGER NOT NULL DEFAULT 0 CHECK (secret IN (0, 1))
) STRICT;

CREATE TABLE user_achievements (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  earned_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, achievement_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE life_list (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species_id TEXT NOT NULL REFERENCES species(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('region', 'event', 'quest', 'minigame', 'migration', 'friend')),
  note TEXT NOT NULL DEFAULT '',
  first_seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, species_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE minigames (
  id TEXT PRIMARY KEY,
  name_key TEXT NOT NULL,
  config TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE minigame_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL REFERENCES minigames(id) ON DELETE CASCADE,
  seed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'submitted', 'validated', 'rejected', 'expired')),
  score INTEGER CHECK (score IS NULL OR score >= 0),
  reward INTEGER NOT NULL DEFAULT 0 CHECK (reward >= 0),
  proof TEXT CHECK (proof IS NULL OR json_valid(proof)),
  started_at INTEGER NOT NULL,
  finished_at INTEGER
) STRICT;

CREATE INDEX minigame_runs_board ON minigame_runs (game_id, score DESC) WHERE status = 'validated';
CREATE INDEX minigame_runs_user ON minigame_runs (user_id, started_at DESC);
`
}