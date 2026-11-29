import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { credit } from '../economy/wallet.ts'
import { gameOf } from './games.ts'
import type { Proof } from './games.ts'

type GameErrorCode = 'unknown_game' | 'not_hatched' | 'too_many_runs' | 'not_found' | 'closed'

export class GameError extends Error {
  readonly code: GameErrorCode

  constructor(code: GameErrorCode) {
    super(code)
    this.name = 'GameError'
    this.code = code
  }
}

export const MINIGAME_DAILY_CAP = 60
const RUNS_PER_DAY = 30
const DAY = 86_400_000
const EXPIRES_AFTER = 600_000
const dayStart = (now: number): number => Math.floor(now / DAY) * DAY

export type RunResult = { status: 'validated' | 'rejected' | 'expired'; score: number; reward: number; capped: boolean }
export type BoardRow = { handle: string; name: string; score: number }

export function startRun(db: Db, userId: string, gameId: string, now: number = Date.now()): { run: string; data: unknown } {
  const game = gameOf(gameId)
  return db.transaction((tx) => {
    if (!game || tx.get('SELECT 1 AS found FROM minigames WHERE id = ? AND active = 1', gameId) === null) throw new GameError('unknown_game')
    if (tx.get('SELECT 1 AS found FROM wallets WHERE user_id = ?', userId) === null) throw new GameError('not_hatched')
    const today = tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM minigame_runs WHERE user_id = ? AND started_at >= ?', userId, dayStart(now))?.n ?? 0
    if (today >= RUNS_PER_DAY) throw new GameError('too_many_runs')
    tx.run("UPDATE minigame_runs SET status = 'expired', finished_at = ? WHERE user_id = ? AND game_id = ? AND status = 'started'", now, userId, gameId)
    const run = newId(now)
    const seed = crypto.randomUUID()
    tx.run('INSERT INTO minigame_runs (id, user_id, game_id, seed, started_at) VALUES (?, ?, ?, ?, ?)', run, userId, gameId, seed, now)
    return { run, data: game.publicData(seed) }
  })
}

export function submitRun(db: Db, userId: string, runId: string, proof: Proof, now: number = Date.now()): RunResult {
  return db.transaction((tx) => {
    const run = tx.get<{ gameId: string; seed: string; status: string; startedAt: number }>(
      'SELECT game_id AS gameId, seed, status, started_at AS startedAt FROM minigame_runs WHERE id = ? AND user_id = ?', runId, userId
    )
    const game = run ? gameOf(run.gameId) : undefined
    if (!run || !game) throw new GameError('not_found')
    if (run.status !== 'started') throw new GameError('closed')
    const none = { score: 0, reward: 0, capped: false }
    if (now - run.startedAt > EXPIRES_AFTER) {
      tx.run("UPDATE minigame_runs SET status = 'expired', finished_at = ? WHERE id = ?", now, runId)
      return { status: 'expired', ...none }
    }
    const score = game.score(run.seed, proof, now - run.startedAt)
    if (score === null) {
      tx.run("UPDATE minigame_runs SET status = 'rejected', finished_at = ? WHERE id = ?", now, runId)
      return { status: 'rejected', ...none }
    }
    const earned = tx.get<{ n: number }>("SELECT COALESCE(SUM(reward), 0) AS n FROM minigame_runs WHERE user_id = ? AND status = 'validated' AND finished_at >= ?", userId, dayStart(now))?.n ?? 0
    const wanted = game.reward(score)
    const granted = Math.min(wanted, Math.max(0, MINIGAME_DAILY_CAP - earned))
    tx.run("UPDATE minigame_runs SET status = 'validated', score = ?, reward = ?, proof = ?, finished_at = ? WHERE id = ?", score, granted, JSON.stringify(proof), now, runId)
    if (granted > 0) credit(tx, userId, granted, 'minigame', { type: 'minigame', id: runId }, `minigame:${runId}`, now)
    return { status: 'validated', score, reward: granted, capped: granted < wanted }
  })
}

export function expireRuns(db: Db, now: number = Date.now()): number {
  return db.run("UPDATE minigame_runs SET status = 'expired', finished_at = ? WHERE status = 'started' AND started_at < ?", now, now - EXPIRES_AFTER).changes
}

export function board(db: Db, gameId: string, period: 'day' | 'week' | 'all', now: number = Date.now(), limit = 20): BoardRow[] {
  const today = dayStart(now)
  const from = period === 'day' ? today : period === 'week' ? today - ((new Date(today).getUTCDay() + 6) % 7) * DAY : 0
  return db.all<BoardRow>(
    `SELECT p.handle, p.display_name AS name, MAX(r.score) AS score FROM minigame_runs r
     JOIN profiles p ON p.user_id = r.user_id JOIN users u ON u.id = r.user_id
     WHERE r.game_id = ? AND r.status = 'validated' AND r.finished_at >= ? AND u.status = 'active'
     GROUP BY r.user_id ORDER BY score DESC, MIN(r.finished_at) LIMIT ?`,
    gameId, from, limit
  )
}

export function bestScore(db: Db, userId: string, gameId: string): number | null {
  return db.get<{ best: number | null }>("SELECT MAX(score) AS best FROM minigame_runs WHERE user_id = ? AND game_id = ? AND status = 'validated'", userId, gameId)?.best ?? null
}

export function earnedToday(db: Db, userId: string, now: number = Date.now()): number {
  return db.get<{ n: number }>("SELECT COALESCE(SUM(reward), 0) AS n FROM minigame_runs WHERE user_id = ? AND status = 'validated' AND finished_at >= ?", userId, dayStart(now))?.n ?? 0
}