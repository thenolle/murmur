export const mediaInUse = (alias: string): string =>
  `(EXISTS (SELECT 1 FROM post_media u1 WHERE u1.media_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM messages u2 WHERE u2.media_id = ${alias}.id)
    OR EXISTS (SELECT 1 FROM stories u3 WHERE u3.media_id = ${alias}.id))`