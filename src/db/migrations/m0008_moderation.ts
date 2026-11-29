import type { Migration } from '../migrator.ts'

export const moderation: Migration = {
  id: 8,
  name: 'moderation',
  sql: `
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('user', 'post', 'story', 'message', 'media', 'nest', 'event', 'proposal')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '' CHECK (length(details) <= 2000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'actioned', 'dismissed')),
  priority INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'automation')),
  assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
) STRICT;

CREATE INDEX reports_queue ON reports (status, priority DESC, created_at) WHERE status IN ('open', 'reviewing');
CREATE INDEX reports_target ON reports (target_type, target_id);

CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  moderator_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  automated INTEGER NOT NULL DEFAULT 0 CHECK (automated IN (0, 1)),
  target_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT,
  target_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('warn', 'remove', 'limit', 'mute', 'suspend', 'ban', 'restore', 'note')),
  reason TEXT NOT NULL,
  report_id TEXT REFERENCES reports(id) ON DELETE SET NULL,
  expires_at INTEGER,
  reverted_at INTEGER,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX moderation_actions_user ON moderation_actions (target_user_id, created_at DESC);

CREATE TABLE strikes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_id TEXT REFERENCES moderation_actions(id) ON DELETE SET NULL,
  points INTEGER NOT NULL CHECK (points > 0),
  expires_at INTEGER,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX strikes_user ON strikes (user_id, expires_at);

CREATE TABLE appeals (
  id TEXT PRIMARY KEY,
  action_id TEXT NOT NULL REFERENCES moderation_actions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'overturned')),
  reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolution TEXT,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  UNIQUE (action_id, user_id)
) STRICT;

CREATE TABLE filter_rules (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('word', 'regex', 'link', 'domain')),
  pattern TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('flag', 'hold', 'block', 'limit')),
  severity INTEGER NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 10),
  scope TEXT NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'posts', 'messages', 'profiles')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE media_blocklist (
  phash TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE user_limits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('no_post', 'no_message', 'no_media', 'shadow', 'slow_mode')),
  action_id TEXT REFERENCES moderation_actions(id) ON DELETE SET NULL,
  reason TEXT NOT NULL DEFAULT '',
  expires_at INTEGER,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX user_limits_user ON user_limits (user_id, kind);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  data TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  ip_hash TEXT,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX audit_log_actor ON audit_log (actor_id, created_at DESC);
CREATE INDEX audit_log_target ON audit_log (target_type, target_id);

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload)),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'dead')),
  dedupe_key TEXT UNIQUE,
  run_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  locked_until INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
) STRICT;

CREATE INDEX jobs_due ON jobs (run_at) WHERE status IN ('queued', 'failed');
`
}