import type { Migration } from '../migrator.ts'

export const search: Migration = {
  id: 9,
  name: 'search',
  sql: `
CREATE VIRTUAL TABLE posts_fts USING fts5(
  body,
  content = 'posts',
  content_rowid = 'seq',
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER posts_fts_insert AFTER INSERT ON posts BEGIN
  INSERT INTO posts_fts (rowid, body) VALUES (new.seq, new.body);
END;

CREATE TRIGGER posts_fts_delete AFTER DELETE ON posts BEGIN
  INSERT INTO posts_fts (posts_fts, rowid, body) VALUES ('delete', old.seq, old.body);
END;

CREATE TRIGGER posts_fts_update AFTER UPDATE OF body ON posts BEGIN
  INSERT INTO posts_fts (posts_fts, rowid, body) VALUES ('delete', old.seq, old.body);
  INSERT INTO posts_fts (rowid, body) VALUES (new.seq, new.body);
END;
`
}