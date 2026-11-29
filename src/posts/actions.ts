import { bumpStat } from '../avatars/unlocks.ts'
import type { Db } from '../db/database.ts'
import { notify } from '../notifications/notify.ts'
import { PostError } from './errors.ts'
import { getVisible } from './query.ts'

function target(db: Db, userId: string, postId: string) {
  const post = getVisible(db, userId, postId)
  if (!post) throw new PostError('not_found')
  return post
}

export function perch(db: Db, userId: string, postId: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const post = target(tx, userId, postId)
    if (tx.run('INSERT INTO perches (user_id, post_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', userId, postId, now).changes === 0) return
    tx.run('UPDATE posts SET perch_count = perch_count + 1 WHERE id = ?', postId)
    if (post.authorId === userId) return
    notify(tx, post.authorId, 'post.perched', userId, now, { type: 'post', id: postId })
    bumpStat(tx, post.authorId, 'perches_received', 1, now)
    bumpStat(tx, userId, 'perches_given', 1, now)
  })
}

export function unperch(db: Db, userId: string, postId: string): void {
  db.transaction((tx) => {
    if (tx.run('DELETE FROM perches WHERE user_id = ? AND post_id = ?', userId, postId).changes > 0) {
      tx.run('UPDATE posts SET perch_count = MAX(perch_count - 1, 0) WHERE id = ?', postId)
    }
  })
}

export function repost(db: Db, userId: string, postId: string, now: number = Date.now()): void {
  db.transaction((tx) => {
    const post = target(tx, userId, postId)
    if (post.visibility !== 'public') throw new PostError('forbidden')
    if (tx.run('INSERT INTO reposts (user_id, post_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', userId, postId, now).changes === 0) return
    tx.run('UPDATE posts SET repost_count = repost_count + 1 WHERE id = ?', postId)
    if (post.authorId !== userId) notify(tx, post.authorId, 'post.reposted', userId, now, { type: 'post', id: postId })
  })
}

export function unrepost(db: Db, userId: string, postId: string): void {
  db.transaction((tx) => {
    if (tx.run('DELETE FROM reposts WHERE user_id = ? AND post_id = ?', userId, postId).changes > 0) {
      tx.run('UPDATE posts SET repost_count = MAX(repost_count - 1, 0) WHERE id = ?', postId)
    }
  })
}

export function vote(db: Db, userId: string, postId: string, optionIds: string[], now: number = Date.now()): void {
  db.transaction((tx) => {
    target(tx, userId, postId)
    const poll = tx.get<{ closesAt: number; multiple: number }>('SELECT closes_at AS closesAt, multiple FROM polls WHERE post_id = ?', postId)
    if (!poll) throw new PostError('not_found')
    if (poll.closesAt <= now) throw new PostError('poll_closed')
    const chosen = [...new Set(optionIds)]
    if (chosen.length === 0 || (poll.multiple === 0 && chosen.length > 1)) throw new PostError('bad_option')
    for (const id of chosen) {
      if (tx.get('SELECT 1 AS found FROM poll_options WHERE id = ? AND post_id = ?', id, postId) === null) throw new PostError('bad_option')
    }
    if (tx.get('SELECT 1 AS found FROM poll_votes WHERE post_id = ? AND user_id = ?', postId, userId) !== null) throw new PostError('already_voted')
    for (const id of chosen) {
      tx.run('INSERT INTO poll_votes (option_id, post_id, user_id, created_at) VALUES (?, ?, ?, ?)', id, postId, userId, now)
      tx.run('UPDATE poll_options SET vote_count = vote_count + 1 WHERE id = ?', id)
    }
  })
}

export function bookmark(db: Db, userId: string, postId: string, now: number = Date.now()): void {
  target(db, userId, postId)
  db.run('INSERT INTO bookmarks (user_id, post_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', userId, postId, now)
}

export function unbookmark(db: Db, userId: string, postId: string): void {
  db.run('DELETE FROM bookmarks WHERE user_id = ? AND post_id = ?', userId, postId)
}