import type { ArtManifest } from '../art/scan.ts'
import { avatarForUser } from '../avatars/spec.ts'
import type { AvatarView } from '../avatars/types.ts'
import type { Db } from '../db/database.ts'
import { listMutedWords } from '../social/graph.ts'
import { ftsQuery, limits, tokenize } from './text.ts'
import type { Token } from './text.ts'

type PostRow = {
  seq: number; id: string; kind: string; body: string; visibility: string; sensitive: number
  parentId: string | null; rootId: string | null; quoteOfId: string | null; authorId: string; nestId: string | null
  perches: number; replies: number; reposts: number; quotes: number; createdAt: number; editedAt: number | null
}

type Row = PostRow & { repostBy: string | null }

export type PostView = {
  id: string; kind: string; title: string | null; body: string; tokens: Token[]
  visibility: string; sensitive: boolean; createdAt: number; editedAt: number | null; parentId: string | null
  nest: { slug: string; name: string } | null
  author: { id: string; handle: string; name: string; avatar: AvatarView | null }
  counts: { perches: number; replies: number; reposts: number; quotes: number }
  me: { perched: boolean; reposted: boolean; bookmarked: boolean; mine: boolean; canEdit: boolean } | null
  repostedBy: string | null
  media: { id: string; kind: string; alt: string; width: number | null; height: number | null }[]
  quote: { id: string; body: string; handle: string; name: string } | 'unavailable' | null
  poll: { open: boolean; multiple: boolean; total: number; options: { id: string; label: string; votes: number }[]; voted: string[] } | null
}

type Page = { items: PostView[]; next: string | null }

const COLUMNS = `p.seq, p.id, p.kind, p.body, p.visibility, p.sensitive, p.parent_id AS parentId, p.root_id AS rootId,
  p.quote_of_id AS quoteOfId, p.author_id AS authorId, p.nest_id AS nestId, p.perch_count AS perches, p.reply_count AS replies,
  p.repost_count AS reposts, p.quote_count AS quotes, p.created_at AS createdAt, p.edited_at AS editedAt`

const VISIBLE = `p.deleted_at IS NULL AND p.state = 'visible' AND (
  p.author_id = ? OR (
    NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = p.author_id) OR (b.blocker_id = p.author_id AND b.blocked_id = ?))
    AND EXISTS (SELECT 1 FROM users au JOIN profiles ap ON ap.user_id = au.id WHERE au.id = p.author_id AND au.status = 'active' AND (
      (p.visibility = 'public' AND ap.visibility = 'public')
      OR (p.visibility IN ('public', 'flock') AND EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = p.author_id AND f.status = 'accepted'))
      OR (p.visibility = 'mentioned' AND EXISTS (SELECT 1 FROM mentions m WHERE m.post_id = p.id AND m.user_id = ?))
      OR (p.visibility = 'nest' AND EXISTS (SELECT 1 FROM nests n WHERE n.id = p.nest_id AND n.deleted_at IS NULL AND (
        n.visibility IN ('public', 'restricted')
        OR EXISTS (SELECT 1 FROM nest_members nm WHERE nm.nest_id = n.id AND nm.user_id = ? AND nm.status = 'active'))))
      OR (p.root_id IS NOT NULL AND p.visibility IN ('flock', 'mentioned') AND EXISTS (
        SELECT 1 FROM posts r WHERE r.id = p.root_id AND r.deleted_at IS NULL AND (
          r.author_id = ?
          OR (r.visibility = 'flock' AND EXISTS (SELECT 1 FROM follows rf WHERE rf.follower_id = ? AND rf.followee_id = r.author_id AND rf.status = 'accepted'))
          OR (r.visibility = 'mentioned' AND EXISTS (SELECT 1 FROM mentions rm WHERE rm.post_id = r.id AND rm.user_id = ?))
        )
      ))
    ))
  )
)`

const visibleArgs = (viewerId: string | null): string[] => Array.from({ length: 9 }, () => viewerId ?? '')

const FOLLOWED = "SELECT followee_id FROM follows WHERE follower_id = ? AND status = 'accepted'"
const MUTED = 'SELECT muted_id FROM mutes WHERE user_id = ? AND (expires_at IS NULL OR expires_at > ?)'

export function getVisible(db: Db, viewerId: string | null, postId: string): PostRow | null {
  return db.get<PostRow>(`SELECT ${COLUMNS} FROM posts p WHERE p.id = ? AND ${VISIBLE}`, postId, ...visibleArgs(viewerId))
}

function mutedWords(db: Db, viewerId: string | null): (row: Row) => boolean {
  const words = viewerId === null ? [] : listMutedWords(db, viewerId)
  if (words.length === 0) return () => true
  const patterns = words.map((word) => {
    const escaped = word.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(word.wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped, 'iu')
  })
  return (row) => row.authorId === viewerId || !patterns.some((pattern) => pattern.test(row.body))
}

function hydrate(db: Db, art: ArtManifest, viewerId: string | null, rows: Row[], now: number): PostView[] {
  const avatars = new Map<string, AvatarView | null>()
  const who = (id: string) =>
    db.get<{ handle: string; name: string }>('SELECT handle, display_name AS name FROM profiles WHERE user_id = ?', id) ?? { handle: 'unknown', name: 'Unknown bird' }

  return rows.map((row): PostView => {
    const author = who(row.authorId)
    if (!avatars.has(row.authorId)) avatars.set(row.authorId, avatarForUser(db, art, row.authorId))

    const quoted = row.quoteOfId === null ? null : getVisible(db, viewerId, row.quoteOfId)
    const quote = row.quoteOfId === null ? null : quoted === null ? 'unavailable' : { id: quoted.id, body: quoted.body.slice(0, 200), ...who(quoted.authorId) }

    const poll = db.get<{ closesAt: number; multiple: number }>('SELECT closes_at AS closesAt, multiple FROM polls WHERE post_id = ?', row.id)
    const options = poll ? db.all<{ id: string; label: string; votes: number }>('SELECT id, label, vote_count AS votes FROM poll_options WHERE post_id = ? ORDER BY position', row.id) : []
    const voted = poll && viewerId !== null ? db.all<{ id: string }>('SELECT option_id AS id FROM poll_votes WHERE post_id = ? AND user_id = ?', row.id, viewerId).map((vote) => vote.id) : []

    const mine = viewerId === row.authorId
    return {
      id: row.id,
      kind: row.kind,
      title: db.get<{ title: string }>('SELECT title FROM articles WHERE post_id = ?', row.id)?.title ?? null,
      body: row.body,
      tokens: tokenize(row.body),
      visibility: row.visibility,
      sensitive: row.sensitive === 1,
      createdAt: row.createdAt,
      editedAt: row.editedAt,
      parentId: row.parentId,
      nest: row.nestId === null ? null : (db.get<{ slug: string; name: string }>('SELECT slug, name FROM nests WHERE id = ? AND deleted_at IS NULL', row.nestId) ?? null),
      author: { id: row.authorId, ...author, avatar: avatars.get(row.authorId) ?? null },
      counts: { perches: row.perches, replies: row.replies, reposts: row.reposts, quotes: row.quotes },
      me: viewerId === null ? null : {
        perched: db.get('SELECT 1 AS found FROM perches WHERE user_id = ? AND post_id = ?', viewerId, row.id) !== null,
        reposted: db.get('SELECT 1 AS found FROM reposts WHERE user_id = ? AND post_id = ?', viewerId, row.id) !== null,
        bookmarked: db.get('SELECT 1 AS found FROM bookmarks WHERE user_id = ? AND post_id = ?', viewerId, row.id) !== null,
        mine,
        canEdit: mine && now - row.createdAt < limits.editMs
      },
      repostedBy: row.repostBy === null ? null : who(row.repostBy).handle,
      media: db.all<{ id: string; kind: string; alt: string; width: number | null; height: number | null }>(
        `SELECT m.id, m.kind, m.alt_text AS alt, m.width, m.height FROM post_media pm JOIN media m ON m.id = pm.media_id
         WHERE pm.post_id = ? AND m.status = 'ready' ORDER BY pm.position`,
        row.id
      ),
      quote,
      poll: poll ? { open: poll.closesAt > now, multiple: poll.multiple === 1, total: options.reduce((sum, option) => sum + option.votes, 0), options, voted } : null
    }
  })
}

function finish(db: Db, art: ArtManifest, viewerId: string | null, rows: Row[], now: number): PostView[] {
  return hydrate(db, art, viewerId, rows.filter(mutedWords(db, viewerId)), now)
}

export function homeFeed(db: Db, art: ArtManifest, viewerId: string, cursor: string | null, now: number = Date.now(), limit = 20): Page {
  const [rawAt, rawId] = (cursor ?? '').split('.')
  const sortAt = Number(rawAt) > 0 ? Number(rawAt) : Number.MAX_SAFE_INTEGER
  const id = rawId ?? '\uffff'
  const v = visibleArgs(viewerId)
  const rows = db.all<Row & { sortAt: number }>(
    `SELECT * FROM (
       SELECT ${COLUMNS}, NULL AS repostBy, p.created_at AS sortAt FROM posts p
        WHERE ${VISIBLE} AND p.parent_id IS NULL AND (p.author_id = ? OR p.author_id IN (${FOLLOWED})) AND p.author_id NOT IN (${MUTED})
       UNION ALL
       SELECT ${COLUMNS}, r.user_id AS repostBy, r.created_at AS sortAt FROM reposts r JOIN posts p ON p.id = r.post_id
        WHERE r.user_id IN (${FOLLOWED}) AND r.user_id NOT IN (${MUTED}) AND p.author_id NOT IN (${MUTED}) AND ${VISIBLE} AND p.visibility = 'public'
     ) WHERE (sortAt < ? OR (sortAt = ? AND id < ?)) ORDER BY sortAt DESC, id DESC LIMIT ?`,
    ...v, viewerId, viewerId, viewerId, now,
    viewerId, viewerId, now, viewerId, now, ...v,
    sortAt, sortAt, id, limit + 1
  )
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return { items: finish(db, art, viewerId, page, now), next: rows.length > limit && last ? `${last.sortAt}.${last.id}` : null }
}

export function profilePosts(db: Db, art: ArtManifest, viewerId: string | null, ownerId: string, cursor: string | null, now: number = Date.now(), limit = 20): Page {
  return seqPage(db, art, viewerId, 'FROM posts p WHERE p.author_id = ?', [ownerId], cursor, now, limit)
}

function seqPage(db: Db, art: ArtManifest, viewerId: string | null, from: string, args: (string | number)[], cursor: string | null, now: number, limit = 20): Page {
  const before = Number(cursor) > 0 ? Number(cursor) : Number.MAX_SAFE_INTEGER
  const rows = db.all<Row>(
    `SELECT ${COLUMNS}, NULL AS repostBy ${from} AND ${VISIBLE} AND p.parent_id IS NULL AND p.seq < ? ORDER BY p.seq DESC LIMIT ?`,
    ...args, ...visibleArgs(viewerId), before, limit + 1
  )
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return { items: finish(db, art, viewerId, page, now), next: rows.length > limit && last ? String(last.seq) : null }
}

export function tagPosts(db: Db, art: ArtManifest, viewerId: string | null, tag: string, cursor: string | null, now: number = Date.now()): Page {
  return seqPage(
    db, art, viewerId,
    'FROM post_hashtags ph JOIN hashtags h ON h.id = ph.hashtag_id AND h.tag = ? JOIN posts p ON p.id = ph.post_id WHERE 1 = 1',
    [tag.toLowerCase()], cursor, now
  )
}

export function searchPosts(db: Db, art: ArtManifest, viewerId: string | null, query: string, cursor: string | null, now: number = Date.now()): Page {
  const match = ftsQuery(query)
  if (match === null) return { items: [], next: null }
  return seqPage(db, art, viewerId, 'FROM posts_fts JOIN posts p ON p.seq = posts_fts.rowid WHERE posts_fts MATCH ?', [match], cursor, now)
}

export function shortPosts(db: Db, art: ArtManifest, viewerId: string | null, cursor: string | null, now: number = Date.now()): Page {
  return seqPage(db, art, viewerId, `FROM posts p WHERE p.kind = 'short' AND p.author_id NOT IN (${MUTED})`, [viewerId ?? '', now], cursor, now)
}

export function hotPosts(db: Db, art: ArtManifest, viewerId: string | null, now: number = Date.now(), limit = 10): PostView[] {
  const rows = db.all<Row>(
    `SELECT ${COLUMNS}, NULL AS repostBy FROM posts p
     WHERE p.visibility = 'public' AND p.parent_id IS NULL AND p.created_at > ? AND p.author_id NOT IN (${MUTED}) AND ${VISIBLE}
       AND (p.perch_count + p.repost_count + p.reply_count + p.quote_count) > 0
     ORDER BY (p.perch_count + 2 * p.repost_count + 2 * p.reply_count + 2 * p.quote_count) DESC, p.seq DESC LIMIT ?`,
    now - 48 * 3_600_000, viewerId ?? '', now, ...visibleArgs(viewerId), limit
  )
  return finish(db, art, viewerId, rows, now)
}

export function bookmarkedPosts(db: Db, art: ArtManifest, viewerId: string, cursor: string | null, now: number = Date.now(), limit = 20): Page {
  const before = Number(cursor) > 0 ? Number(cursor) : Number.MAX_SAFE_INTEGER
  const rows = db.all<Row & { savedAt: number }>(
    `SELECT ${COLUMNS}, NULL AS repostBy, b.created_at AS savedAt FROM bookmarks b JOIN posts p ON p.id = b.post_id
     WHERE b.user_id = ? AND b.created_at < ? AND ${VISIBLE} ORDER BY b.created_at DESC LIMIT ?`,
    viewerId, before, ...visibleArgs(viewerId), limit + 1
  )
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  return { items: finish(db, art, viewerId, page, now), next: rows.length > limit && last ? String(last.savedAt) : null }
}

export function postWithReplies(db: Db, art: ArtManifest, viewerId: string | null, postId: string, now: number = Date.now()): { post: PostView; replies: PostView[] } | null {
  const row = getVisible(db, viewerId, postId)
  if (!row) return null
  const replies = db.all<Row>(
    `SELECT ${COLUMNS}, NULL AS repostBy FROM posts p WHERE p.root_id = ? AND ${VISIBLE} ORDER BY p.thread_position LIMIT 200`,
    row.rootId ?? row.id, ...visibleArgs(viewerId)
  )
  const [post] = hydrate(db, art, viewerId, [{ ...row, repostBy: null }], now)
  return post ? { post, replies: finish(db, art, viewerId, replies.filter((reply) => reply.id !== row.id), now) } : null
}

export function listPosts(db: Db, art: ArtManifest, viewerId: string | null, listId: string, cursor: string | null, now: number = Date.now()): Page {
  return seqPage(
    db, art, viewerId,
    `FROM posts p WHERE p.author_id IN (SELECT user_id FROM list_members WHERE list_id = ?) AND p.author_id NOT IN (${MUTED})`,
    [listId, viewerId ?? '', now], cursor, now
  )
}

export function nestPosts(db: Db, art: ArtManifest, viewerId: string | null, nestId: string, cursor: string | null, now: number = Date.now()): Page {
  return seqPage(db, art, viewerId, 'FROM posts p WHERE p.nest_id = ?', [nestId], cursor, now)
}