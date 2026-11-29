import { bumpStat } from '../avatars/unlocks.ts'
import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { mediaInUse } from '../media/usage.ts'
import { reactionKeys } from '../messages/service.ts'
import { cleanBody, size } from '../posts/text.ts'
import { getStory, storyBackgrounds, storyLimits } from './query.ts'

export type StoryErrorCode =
  | 'empty' | 'too_long' | 'bad_text' | 'media_invalid' | 'bad_audience' | 'bad_background' | 'limit'
  | 'not_found' | 'forbidden' | 'bad_reaction' | 'title_invalid' | 'too_many' | 'not_hatched'

export class StoryError extends Error {
  readonly code: StoryErrorCode

  constructor(code: StoryErrorCode) {
    super(code)
    this.name = 'StoryError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  empty: 'Add some text or pick an image or video.',
  too_long: 'Story text can be up to 280 characters.',
  bad_text: 'That text contains characters we cannot accept.',
  media_invalid: 'Pick one of your finished image or video uploads that is not used yet.',
  bad_audience: 'Pick who can see this story.',
  bad_background: 'Pick one of the backgrounds.',
  limit: 'You can post 30 stories a day.',
  not_found: 'That story could not be found.',
  forbidden: 'You cannot do that.',
  bad_reaction: 'Unknown reaction.',
  title_invalid: 'Highlight names need 1 to 40 characters and at least one story.',
  too_many: 'You can have up to 10 highlights.',
  not_hatched: 'Hatch your bird first.'
}

export const storyText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))

export type StoryInput = { text: string; background: string; audience: string; mediaId: string | null }

export function createStory(db: Db, authorId: string, input: StoryInput, now: number = Date.now()): string {
  const text = cleanBody(input.text)
  if (text === null) throw new StoryError('bad_text')
  if (size(text) > storyLimits.text) throw new StoryError('too_long')
  if (text === '' && input.mediaId === null) throw new StoryError('empty')
  if (!['public', 'flock', 'close'].includes(input.audience)) throw new StoryError('bad_audience')
  if (!(storyBackgrounds as readonly string[]).includes(input.background)) throw new StoryError('bad_background')

  return db.transaction((tx) => {
    if (tx.get("SELECT 1 AS found FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status = 'active'", authorId) === null) throw new StoryError('not_hatched')
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM stories WHERE author_id = ? AND created_at > ?', authorId, now - 86_400_000)?.n ?? 0) >= storyLimits.perDay) throw new StoryError('limit')
    if (input.mediaId !== null) {
      const media = tx.get<{ kind: string }>(
        `SELECT kind FROM media m WHERE m.id = ? AND m.owner_id = ? AND m.status = 'ready' AND NOT ${mediaInUse('m')}`, input.mediaId, authorId
      )
      if (!media || (media.kind !== 'image' && media.kind !== 'video')) throw new StoryError('media_invalid')
    }
    const id = newId(now)
    tx.run(
      'INSERT INTO stories (id, author_id, media_id, text, background, audience, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, authorId, input.mediaId, text === '' ? null : text, input.background, input.audience, now, now + storyLimits.liveMs
    )
    bumpStat(tx, authorId, 'stories', 1, now)
    return id
  })
}

export function recordView(db: Db, viewerId: string, storyId: string, now: number = Date.now()): void {
  const story = getStory(db, viewerId, storyId, now)
  if (!story || story.authorId === viewerId) return
  db.run('INSERT INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', storyId, viewerId, now)
}

export function reactToStory(db: Db, userId: string, storyId: string, reaction: string, now: number = Date.now()): void {
  if (!reactionKeys.includes(reaction)) throw new StoryError('bad_reaction')
  db.transaction((tx) => {
    if (getStory(tx, userId, storyId, now) === null) throw new StoryError('not_found')
    const current = tx.get<{ reaction: string }>('SELECT reaction FROM story_reactions WHERE story_id = ? AND user_id = ?', storyId, userId)
    if (current?.reaction === reaction) {
      tx.run('DELETE FROM story_reactions WHERE story_id = ? AND user_id = ?', storyId, userId)
      return
    }
    tx.run(
      `INSERT INTO story_reactions (story_id, user_id, reaction, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(story_id, user_id) DO UPDATE SET reaction = excluded.reaction, created_at = excluded.created_at`,
      storyId, userId, reaction, now
    )
  })
}

export function deleteStory(db: Db, authorId: string, id: string): string[] {
  return db.transaction((tx) => {
    const row = tx.get<{ mediaId: string | null }>('SELECT media_id AS mediaId FROM stories WHERE id = ? AND author_id = ?', id, authorId)
    if (!row) throw new StoryError('not_found')
    tx.run('DELETE FROM stories WHERE id = ?', id)
    if (row.mediaId === null) return []
    tx.run('DELETE FROM media WHERE id = ?', row.mediaId)
    return [row.mediaId]
  })
}

export function archiveExpired(db: Db, now: number = Date.now()): number {
  return db.run('UPDATE stories SET archived_at = ? WHERE expires_at <= ? AND archived_at IS NULL AND deleted_at IS NULL', now, now).changes
}

export function sweepArchive(db: Db, now: number = Date.now()): string[] {
  return db.transaction((tx) => {
    const rows = tx.all<{ id: string; mediaId: string | null }>(
      `SELECT id, media_id AS mediaId FROM stories s WHERE archived_at IS NOT NULL AND archived_at < ?
         AND NOT EXISTS (SELECT 1 FROM highlight_stories h WHERE h.story_id = s.id)`,
      now - storyLimits.archiveMs
    )
    const media: string[] = []
    for (const row of rows) {
      tx.run('DELETE FROM stories WHERE id = ?', row.id)
      if (row.mediaId !== null) {
        tx.run('DELETE FROM media WHERE id = ?', row.mediaId)
        media.push(row.mediaId)
      }
    }
    return media
  })
}

export function createHighlight(db: Db, userId: string, rawTitle: string, storyIds: string[], now: number = Date.now()): string {
  const title = rawTitle.normalize('NFC').replace(/\s+/g, ' ').trim()
  const ids = [...new Set(storyIds)]
  if (size(title) < 1 || size(title) > 40 || /\p{C}/u.test(title) || ids.length < 1 || ids.length > storyLimits.highlightStories) throw new StoryError('title_invalid')
  return db.transaction((tx) => {
    if ((tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM highlights WHERE user_id = ?', userId)?.n ?? 0) >= storyLimits.highlights) throw new StoryError('too_many')
    for (const storyId of ids) {
      if (tx.get('SELECT 1 AS found FROM stories WHERE id = ? AND author_id = ? AND deleted_at IS NULL', storyId, userId) === null) throw new StoryError('not_found')
    }
    const id = newId(now)
    tx.run('INSERT INTO highlights (id, user_id, title, position, created_at) VALUES (?, ?, ?, ?, ?)', id, userId, title, now, now)
    ids.forEach((storyId, position) => tx.run('INSERT INTO highlight_stories (highlight_id, story_id, position) VALUES (?, ?, ?)', id, storyId, position))
    return id
  })
}

export function deleteHighlight(db: Db, userId: string, id: string): void {
  if (db.run('DELETE FROM highlights WHERE id = ? AND user_id = ?', id, userId).changes === 0) throw new StoryError('not_found')
}