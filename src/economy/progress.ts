import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { titleOf } from './catalog.ts'
import type { Metric } from './catalog.ts'
import { EconomyError, credit } from './wallet.ts'

const DAY = 86_400_000
const FOREVER = Number.MAX_SAFE_INTEGER

const metrics: Record<Metric, string> = {
  posts: 'SELECT COUNT(*) AS n FROM posts WHERE author_id = ? AND parent_id IS NULL AND deleted_at IS NULL AND created_at >= ? AND created_at < ?',
  replies: 'SELECT COUNT(*) AS n FROM posts WHERE author_id = ? AND parent_id IS NOT NULL AND deleted_at IS NULL AND created_at >= ? AND created_at < ?',
  follows: "SELECT COUNT(*) AS n FROM follows WHERE follower_id = ? AND status = 'accepted' AND created_at >= ? AND created_at < ?",
  stories: 'SELECT COUNT(*) AS n FROM stories WHERE author_id = ? AND created_at >= ? AND created_at < ?',
  messages: 'SELECT COUNT(*) AS n FROM messages WHERE sender_id = ? AND deleted_at IS NULL AND created_at >= ? AND created_at < ?',
  bookmarks: 'SELECT COUNT(*) AS n FROM bookmarks WHERE user_id = ? AND created_at >= ? AND created_at < ?'
}

const count = (db: Db, userId: string, metric: Metric, from: number, to: number): number => db.get<{ n: number }>(metrics[metric], userId, from, to)?.n ?? 0

function periodOf(kind: string, now: number): { key: string; from: number; to: number } {
  const dayStart = Math.floor(now / DAY) * DAY
  if (kind === 'daily') return { key: `d:${new Date(dayStart).toISOString().slice(0, 10)}`, from: dayStart, to: dayStart + DAY }
  const from = dayStart - ((new Date(dayStart).getUTCDay() + 6) % 7) * DAY
  return { key: `w:${new Date(from).toISOString().slice(0, 10)}`, from, to: from + 7 * DAY }
}

export type QuestView = { id: string; kind: string; title: string; target: number; progress: number; reward: number; claimed: boolean; claimable: boolean; endsAt: number }
export type AchievementView = { id: string; title: string; reward: number; atLeast: number; progress: number; earned: boolean }

export function questStatus(db: Db, userId: string, now: number = Date.now()): QuestView[] {
  const rows = db.all<{ id: string; kind: string; rule: string; reward: string }>("SELECT id, kind, rule, reward FROM quests WHERE active = 1 ORDER BY kind, id")
  return rows.map((row): QuestView => {
    const rule = JSON.parse(row.rule) as { metric: Metric; target: number }
    const period = periodOf(row.kind, now)
    const claimed = db.get('SELECT 1 AS found FROM user_quests WHERE user_id = ? AND quest_id = ? AND period_key = ? AND claimed_at IS NOT NULL', userId, row.id, period.key) !== null
    const progress = Math.min(count(db, userId, rule.metric, period.from, period.to), rule.target)
    return {
      id: row.id, kind: row.kind, title: titleOf(row.id), target: rule.target, progress, reward: (JSON.parse(row.reward) as { feathers: number }).feathers,
      claimed, claimable: !claimed && progress >= rule.target, endsAt: period.to
    }
  })
}

export function claimQuest(db: Db, userId: string, questId: string, now: number = Date.now()): number {
  return db.transaction((tx) => {
    const row = tx.get<{ kind: string; rule: string; reward: string }>('SELECT kind, rule, reward FROM quests WHERE id = ? AND active = 1', questId)
    if (!row) throw new EconomyError('unknown')
    const rule = JSON.parse(row.rule) as { metric: Metric; target: number }
    const feathers = (JSON.parse(row.reward) as { feathers: number }).feathers
    const period = periodOf(row.kind, now)
    if (tx.get('SELECT 1 AS found FROM user_quests WHERE user_id = ? AND quest_id = ? AND period_key = ? AND claimed_at IS NOT NULL', userId, questId, period.key) !== null) {
      throw new EconomyError('already_claimed')
    }
    const progress = count(tx, userId, rule.metric, period.from, period.to)
    if (progress < rule.target) throw new EconomyError('not_ready')
    credit(tx, userId, feathers, 'quest', { type: 'quest', id: questId }, `quest:${questId}:${period.key}:${userId}`, now)
    tx.run(
      `INSERT INTO user_quests (user_id, quest_id, period_key, progress, completed_at, claimed_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, quest_id, period_key) DO UPDATE SET progress = excluded.progress, completed_at = excluded.completed_at, claimed_at = excluded.claimed_at`,
      userId, questId, period.key, progress, now, now
    )
    return feathers
  })
}

export function refreshAchievements(db: Db, userId: string, now: number = Date.now()): string[] {
  return db.transaction((tx) => {
    const earned: string[] = []
    const rows = tx.all<{ id: string; rule: string; reward: string }>(
      'SELECT id, rule, reward FROM achievements WHERE id NOT IN (SELECT achievement_id FROM user_achievements WHERE user_id = ?)', userId
    )
    for (const row of rows) {
      const rule = JSON.parse(row.rule) as { metric: Metric; atLeast: number }
      if (count(tx, userId, rule.metric, 0, FOREVER) < rule.atLeast) continue
      tx.run('INSERT INTO user_achievements (user_id, achievement_id, earned_at) VALUES (?, ?, ?)', userId, row.id, now)
      credit(tx, userId, (JSON.parse(row.reward) as { feathers: number }).feathers, 'achievement', { type: 'achievement', id: row.id }, `achievement:${row.id}:${userId}`, now)
      tx.run("INSERT INTO notifications (id, user_id, kind, ref_type, ref_id, created_at) VALUES (?, ?, 'achievement.earned', 'achievement', ?, ?)", newId(now), userId, row.id, now)
      earned.push(row.id)
    }
    return earned
  })
}

export function achievementStatus(db: Db, userId: string): AchievementView[] {
  const rows = db.all<{ id: string; rule: string; reward: string; earned: number }>(
    'SELECT a.id, a.rule, a.reward, EXISTS (SELECT 1 FROM user_achievements u WHERE u.user_id = ? AND u.achievement_id = a.id) AS earned FROM achievements a ORDER BY a.id', userId
  )
  return rows.map((row): AchievementView => {
    const rule = JSON.parse(row.rule) as { metric: Metric; atLeast: number }
    return {
      id: row.id, title: titleOf(row.id), reward: (JSON.parse(row.reward) as { feathers: number }).feathers, atLeast: rule.atLeast,
      progress: Math.min(count(db, userId, rule.metric, 0, FOREVER), rule.atLeast), earned: row.earned === 1
    }
  })
}