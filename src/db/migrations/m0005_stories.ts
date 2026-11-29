import type { Migration } from '../migrator.ts'

export const stories: Migration = {
  id: 5,
  name: 'stories',
  sql: `
CREATE TABLE stories (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  text TEXT,
  background TEXT,
  audience TEXT NOT NULL DEFAULT 'flock' CHECK (audience IN ('public', 'flock', 'close')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  archived_at INTEGER,
  deleted_at INTEGER,
  CHECK (media_id IS NOT NULL OR text IS NOT NULL)
) STRICT;

CREATE INDEX stories_author ON stories (author_id, created_at DESC);
CREATE INDEX stories_expiry ON stories (expires_at) WHERE archived_at IS NULL;

CREATE TABLE story_views (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at INTEGER NOT NULL,
  PRIMARY KEY (story_id, viewer_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX story_views_viewer ON story_views (viewer_id, viewed_at DESC);

CREATE TABLE story_reactions (
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (story_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE highlights (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 40),
  cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX highlights_user ON highlights (user_id, position);

CREATE TABLE highlight_stories (
  highlight_id TEXT NOT NULL REFERENCES highlights(id) ON DELETE CASCADE,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (highlight_id, story_id)
) STRICT, WITHOUT ROWID;
`
}