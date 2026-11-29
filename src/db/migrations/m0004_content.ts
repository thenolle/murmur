import type { Migration } from '../migrator.ts'

export const content: Migration = {
  id: 4,
  name: 'content',
  sql: `
CREATE TABLE posts (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('chirp', 'photo', 'gallery', 'poll', 'article', 'short', 'quote')),
  body TEXT NOT NULL DEFAULT '',
  lang TEXT,
  parent_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
  root_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
  thread_position INTEGER,
  quote_of_id TEXT REFERENCES posts(id) ON DELETE SET NULL,
  nest_id TEXT REFERENCES nests(id) ON DELETE CASCADE,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'flock', 'nest', 'mentioned')),
  sensitive INTEGER NOT NULL DEFAULT 0 CHECK (sensitive IN (0, 1)),
  state TEXT NOT NULL DEFAULT 'visible' CHECK (state IN ('visible', 'limited', 'held', 'removed')),
  perch_count INTEGER NOT NULL DEFAULT 0 CHECK (perch_count >= 0),
  reply_count INTEGER NOT NULL DEFAULT 0 CHECK (reply_count >= 0),
  repost_count INTEGER NOT NULL DEFAULT 0 CHECK (repost_count >= 0),
  quote_count INTEGER NOT NULL DEFAULT 0 CHECK (quote_count >= 0),
  view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER,
  CHECK (kind != 'quote' OR quote_of_id IS NOT NULL),
  CHECK (visibility != 'nest' OR nest_id IS NOT NULL)
) STRICT;

CREATE INDEX posts_author ON posts (author_id, created_at DESC);
CREATE INDEX posts_parent ON posts (parent_id, created_at) WHERE parent_id IS NOT NULL;
CREATE INDEX posts_root ON posts (root_id, thread_position) WHERE root_id IS NOT NULL;
CREATE INDEX posts_quote ON posts (quote_of_id) WHERE quote_of_id IS NOT NULL;
CREATE INDEX posts_nest ON posts (nest_id, created_at DESC) WHERE nest_id IS NOT NULL;
CREATE INDEX posts_timeline ON posts (created_at DESC) WHERE deleted_at IS NULL AND state = 'visible' AND parent_id IS NULL;
CREATE INDEX posts_kind ON posts (kind, created_at DESC) WHERE deleted_at IS NULL AND state = 'visible';

CREATE TABLE post_revisions (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX post_revisions_post ON post_revisions (post_id, created_at);

CREATE TABLE post_media (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, media_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE articles (
  post_id TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  slug TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  reading_minutes INTEGER NOT NULL DEFAULT 1 CHECK (reading_minutes >= 1),
  published_at INTEGER
) STRICT;

CREATE TABLE polls (
  post_id TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  closes_at INTEGER NOT NULL,
  multiple INTEGER NOT NULL DEFAULT 0 CHECK (multiple IN (0, 1))
) STRICT;

CREATE TABLE poll_options (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES polls(post_id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  vote_count INTEGER NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  UNIQUE (post_id, position)
) STRICT;

CREATE TABLE poll_votes (
  option_id TEXT NOT NULL REFERENCES poll_options(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES polls(post_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (option_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX poll_votes_user ON poll_votes (post_id, user_id);

CREATE TABLE perches (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX perches_post ON perches (post_id);

CREATE TABLE reposts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX reposts_post ON reposts (post_id);

CREATE TABLE bookmarks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE hashtags (
  id INTEGER PRIMARY KEY,
  tag TEXT NOT NULL UNIQUE COLLATE NOCASE
) STRICT;

CREATE TABLE post_hashtags (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  hashtag_id INTEGER NOT NULL REFERENCES hashtags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, hashtag_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX post_hashtags_tag ON post_hashtags (hashtag_id, post_id);

CREATE TABLE mentions (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX mentions_user ON mentions (user_id);
`
}