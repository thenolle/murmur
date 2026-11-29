import type { Migration } from '../migrator.ts'

export const messaging: Migration = {
  id: 7,
  name: 'messaging',
  sql: `
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('dm', 'group', 'region', 'nest')),
  title TEXT,
  dm_key TEXT UNIQUE,
  region_id TEXT REFERENCES regions(id) ON DELETE CASCADE,
  nest_id TEXT REFERENCES nests(id) ON DELETE CASCADE,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  last_message_at INTEGER,
  CHECK ((kind = 'dm') = (dm_key IS NOT NULL)),
  CHECK ((kind = 'region') = (region_id IS NOT NULL)),
  CHECK ((kind = 'nest') = (nest_id IS NOT NULL))
) STRICT;

CREATE UNIQUE INDEX conversations_region ON conversations (region_id) WHERE kind = 'region';
CREATE UNIQUE INDEX conversations_nest ON conversations (nest_id) WHERE kind = 'nest';

CREATE TABLE conversation_members (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin', 'owner')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'requested', 'left', 'removed')),
  last_read_message_id TEXT,
  muted_until INTEGER,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX conversation_members_user ON conversation_members (user_id, status);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'media', 'system', 'story_reply')),
  body TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  story_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'held', 'removed')),
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER
) STRICT;

CREATE INDEX messages_conversation ON messages (conversation_id, id DESC);
CREATE INDEX messages_sender ON messages (sender_id, created_at DESC);

CREATE TABLE message_reactions (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  actor_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  ref_type TEXT,
  ref_id TEXT,
  data TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  created_at INTEGER NOT NULL,
  read_at INTEGER
) STRICT;

CREATE INDEX notifications_user ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread ON notifications (user_id) WHERE read_at IS NULL;

CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_success_at INTEGER,
  failures INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);
`
}