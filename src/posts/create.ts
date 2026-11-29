import { bumpStat } from '../avatars/unlocks.ts'
import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { mediaInUse } from '../media/usage.ts'
import { afterAccept, assertClean, screen } from '../moderation/filters.ts'
import { assertAllowed } from '../moderation/limits.ts'
import { notify } from '../notifications/notify.ts'
import { allowedBy } from '../social/graph.ts'
import { PostError } from './errors.ts'
import { getVisible } from './query.ts'
import { cleanBody, extract, limits, size, slugify } from './text.ts'

export type PostInput = {
  kind: 'chirp' | 'poll' | 'article'
  body: string
  title: string | null
  visibility: string
  nestId?: string | null
  parentId: string | null
  quoteOfId: string | null
  sensitive: boolean
  poll: { options: string[]; minutes: number; multiple: boolean } | null
  mediaIds: string[]
}

function checkMedia(db: Db, authorId: string, ids: string[]): 'photo' | 'gallery' | 'short' | 'chirp' | null {
  if (ids.length === 0) return null
  if (new Set(ids).size !== ids.length || ids.length > 10) throw new PostError('media_invalid')
  const kinds = ids.map(
    (id) => db.get<{ kind: string }>(
      `SELECT kind FROM media m WHERE m.id = ? AND m.owner_id = ? AND m.status = 'ready' AND NOT ${mediaInUse('m')}`,
      id, authorId
    )?.kind
  )
  if (kinds.some((kind) => kind === undefined)) throw new PostError('media_invalid')
  if (kinds.every((kind) => kind === 'image')) return ids.length === 1 ? 'photo' : 'gallery'
  if (ids.length === 1 && kinds[0] === 'video') return 'short'
  if (ids.length === 1 && kinds[0] === 'audio') return 'chirp'
  throw new PostError('media_invalid')
}

function checkBody(kind: string, raw: string, allowEmpty = false): string {
  const body = cleanBody(raw)
  if (body === null) throw new PostError('bad_text')
  if (body === '' && !allowEmpty) throw new PostError('empty')
  if (size(body) > (kind === 'article' ? limits.article : limits.chirp)) throw new PostError('too_long')
  return body
}

function checkPoll(poll: PostInput['poll']): { options: string[]; minutes: number; multiple: boolean } {
  if (!poll) throw new PostError('poll_invalid')
  const options = poll.options.map((option) => option.normalize('NFC').replace(/\s+/g, ' ').trim()).filter((option) => option !== '')
  const distinct = new Set(options.map((option) => option.toLowerCase()))
  const badLength = options.some((option) => size(option) > 80)
  const badTime = !Number.isInteger(poll.minutes) || poll.minutes < limits.pollMinMinutes || poll.minutes > limits.pollMaxMinutes
  if (options.length < 2 || options.length > 4 || distinct.size !== options.length || badLength || badTime) throw new PostError('poll_invalid')
  return { options, minutes: poll.minutes, multiple: poll.multiple }
}

function linkText(db: Db, postId: string, authorId: string, body: string, now: number): number {
  const found = extract(body)
  db.run('DELETE FROM post_hashtags WHERE post_id = ?', postId)
  for (const tag of found.tags) {
    db.run('INSERT INTO hashtags (tag) VALUES (?) ON CONFLICT DO NOTHING', tag)
    db.run('INSERT INTO post_hashtags (post_id, hashtag_id) SELECT ?, id FROM hashtags WHERE tag = ?', postId, tag)
  }
  let mentioned = 0
  for (const handle of found.mentions) {
    const target = db.get<{ id: string }>(
      "SELECT p.user_id AS id FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.handle = ? AND u.status = 'active'",
      handle
    )
    if (!target || target.id === authorId || !allowedBy(db, authorId, target.id, 'mention.who')) continue
    mentioned++
    const added = db.run('INSERT INTO mentions (post_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', postId, target.id).changes
    if (added > 0) notify(db, target.id, 'post.mention', authorId, now, { type: 'post', id: postId })
  }
  return mentioned
}

export function createPost(db: Db, authorId: string, input: PostInput, now: number = Date.now()): string {
  const body = checkBody(input.kind, input.body, input.mediaIds.length > 0)
  if (!['public', 'flock', 'mentioned', 'nest'].includes(input.visibility)) throw new PostError('bad_visibility')
  const nestInput = input.nestId ?? null
  if (input.parentId === null && (input.visibility === 'nest') !== (nestInput !== null)) throw new PostError('bad_visibility')
  if (nestInput !== null && (input.parentId !== null || input.quoteOfId !== null)) throw new PostError('forbidden')
  if (input.parentId !== null && input.quoteOfId !== null) throw new PostError('forbidden')
  if (input.kind !== 'chirp' && (input.parentId !== null || input.quoteOfId !== null)) throw new PostError('forbidden')
  if (input.mediaIds.length > 0 && (input.kind !== 'chirp' || input.quoteOfId !== null)) throw new PostError('forbidden')

  let title: string | null = null
  if (input.kind === 'article') {
    title = (input.title ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
    if (size(title) < 1 || size(title) > limits.title) throw new PostError('title_invalid')
  }
  const poll = input.kind === 'poll' ? checkPoll(input.poll) : null

  return db.transaction((tx) => {
    assertAllowed(tx, authorId, 'no_post', now)
    if (tx.get("SELECT 1 AS found FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status = 'active'", authorId) === null) {
      throw new PostError('not_hatched')
    }
    const verdict = screen(tx, authorId, title === null ? body : `${title}\n${body}`, 'posts', now)
    let visibility = input.visibility
    let kind: string = input.kind
    let rootId: string | null = null
    let position: number | null = null
    let parentAuthor: string | null = null
    let quoteAuthor: string | null = null
    let nestId: string | null = nestInput

    if (input.parentId !== null) {
      const parent = getVisible(tx, authorId, input.parentId)
      if (!parent) throw new PostError('not_found')
      if (!allowedBy(tx, authorId, parent.authorId, 'reply.who')) throw new PostError('forbidden')
      visibility = parent.visibility
      nestId = parent.nestId
      rootId = parent.rootId ?? parent.id
      position = tx.get<{ n: number }>('SELECT COALESCE(MAX(thread_position), 0) + 1 AS n FROM posts WHERE root_id = ?', rootId)?.n ?? 1
      parentAuthor = parent.authorId
    }
    if (input.quoteOfId !== null) {
      const target = getVisible(tx, authorId, input.quoteOfId)
      if (!target) throw new PostError('not_found')
      if (target.visibility !== 'public' || !allowedBy(tx, authorId, target.authorId, 'quote.who')) throw new PostError('forbidden')
      kind = 'quote'
      quoteAuthor = target.authorId
    }

    if (nestId !== null && tx.get(
      "SELECT 1 AS found FROM nest_members m JOIN nests n ON n.id = m.nest_id WHERE m.nest_id = ? AND m.user_id = ? AND m.status = 'active' AND n.deleted_at IS NULL",
      nestId, authorId
    ) === null) throw new PostError('forbidden')

    const mediaKind = checkMedia(tx, authorId, input.mediaIds)
    if (mediaKind !== null && mediaKind !== 'chirp') kind = mediaKind

    const id = newId(now)
    tx.run(
      `INSERT INTO posts (id, author_id, kind, body, parent_id, root_id, thread_position, quote_of_id, nest_id, visibility, sensitive, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, authorId, kind, body, input.parentId, rootId, position, input.quoteOfId, nestId, visibility, input.sensitive ? 1 : 0, now
    )
    input.mediaIds.forEach((mediaId, position) => tx.run('INSERT INTO post_media (post_id, media_id, position) VALUES (?, ?, ?)', id, mediaId, position))
    if (input.parentId !== null) tx.run('UPDATE posts SET reply_count = reply_count + 1 WHERE id = ?', input.parentId)
    if (input.quoteOfId !== null) tx.run('UPDATE posts SET quote_count = quote_count + 1 WHERE id = ?', input.quoteOfId)

    if (title !== null) {
      const summary = body.replace(/\s+/g, ' ').slice(0, 200)
      const minutes = Math.max(1, Math.ceil(body.split(/\s+/).length / 200))
      tx.run(
        'INSERT INTO articles (post_id, title, slug, summary, reading_minutes, published_at) VALUES (?, ?, ?, ?, ?, ?)',
        id, title, slugify(title) || id.toLowerCase(), summary, minutes, now
      )
    }
    if (poll !== null) {
      tx.run('INSERT INTO polls (post_id, closes_at, multiple) VALUES (?, ?, ?)', id, now + poll.minutes * 60_000, poll.multiple ? 1 : 0)
      poll.options.forEach((label, index) => tx.run('INSERT INTO poll_options (id, post_id, position, label) VALUES (?, ?, ?, ?)', newId(now), id, index, label))
    }

    const mentioned = linkText(tx, id, authorId, body, now)
    if (visibility === 'mentioned') {
      if (parentAuthor !== null && parentAuthor !== authorId) tx.run('INSERT INTO mentions (post_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING', id, parentAuthor)
      else if (input.parentId === null && mentioned === 0) throw new PostError('bad_visibility')
    }

    const ref = { type: 'post', id }
    if (parentAuthor !== null && parentAuthor !== authorId) notify(tx, parentAuthor, 'post.reply', authorId, now, ref)
    if (quoteAuthor !== null && quoteAuthor !== authorId) notify(tx, quoteAuthor, 'post.quote', authorId, now, ref)
    bumpStat(tx, authorId, input.parentId !== null ? 'replies' : 'posts', 1, now)
    afterAccept(tx, authorId, verdict, { type: 'post', id }, now)
    return id
  })
}

export function editPost(db: Db, userId: string, postId: string, rawBody: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const row = tx.get<{ authorId: string; kind: string; body: string; createdAt: number; deletedAt: number | null }>(
      'SELECT author_id AS authorId, kind, body, created_at AS createdAt, deleted_at AS deletedAt FROM posts WHERE id = ?',
      postId
    )
    if (!row || row.deletedAt !== null) throw new PostError('not_found')
    if (row.authorId !== userId) throw new PostError('forbidden')
    if (now - row.createdAt >= limits.editMs) throw new PostError('edit_window')
    const body = checkBody(row.kind, rawBody)
    assertClean(tx, body, 'posts')
    if (body === row.body) return
    tx.run('INSERT INTO post_revisions (id, post_id, body, created_at) VALUES (?, ?, ?, ?)', newId(now), postId, row.body, now)
    tx.run('UPDATE posts SET body = ?, edited_at = ? WHERE id = ?', body, now, postId)
    linkText(tx, postId, userId, body, now)
  })
}

export function deletePost(db: Db, userId: string, postId: string, now: number = Date.now()): string[] {
  return db.transaction((tx) => {
    const row = tx.get<{ authorId: string; parentId: string | null; quoteOfId: string | null; deletedAt: number | null }>(
      'SELECT author_id AS authorId, parent_id AS parentId, quote_of_id AS quoteOfId, deleted_at AS deletedAt FROM posts WHERE id = ?',
      postId
    )
    if (!row || row.deletedAt !== null) throw new PostError('not_found')
    if (row.authorId !== userId) throw new PostError('forbidden')
    const media = tx.all<{ id: string }>(
      'SELECT m.id FROM post_media pm JOIN media m ON m.id = pm.media_id WHERE pm.post_id = ? AND m.owner_id = ?', postId, userId
    ).map((r) => r.id)
    tx.run("UPDATE posts SET body = '', deleted_at = ? WHERE id = ?", now, postId)
    for (const id of media) tx.run('DELETE FROM media WHERE id = ?', id)
    for (const table of ['post_revisions', 'post_media', 'post_hashtags', 'mentions', 'articles', 'polls']) {
      tx.run(`DELETE FROM ${table} WHERE post_id = ?`, postId)
    }
    if (row.parentId !== null) tx.run('UPDATE posts SET reply_count = MAX(reply_count - 1, 0) WHERE id = ?', row.parentId)
    if (row.quoteOfId !== null) tx.run('UPDATE posts SET quote_count = MAX(quote_count - 1, 0) WHERE id = ?', row.quoteOfId)
    return media
  })
}