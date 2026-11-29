import { describe, expect, test } from 'bun:test'
import { wallet } from '../../src/economy/wallet.ts'
import { gameOf, syncMinigames } from '../../src/minigames/games.ts'
import { GameError, MINIGAME_DAILY_CAP, board, earnedToday, expireRuns, startRun, submitRun } from '../../src/minigames/service.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const T0 = Date.UTC(2026, 10, 30, 12)
const MINUTE = 60_000
const DAY = 86_400_000

function world() {
  const db = seededDb()
  syncMinigames(db)
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo') }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof GameError ? error.code : 'other'
  }
  return undefined
}

const none = { answers: undefined, reactions: undefined }

function memoryRun(db: ReturnType<typeof seededDb>, user: string, now: number) {
  const started = startRun(db, user, 'nest-memory', now)
  const sequence = (started.data as { sequence: number[] }).sequence
  const rounds = (count: number, wrongAt = 0) =>
    Array.from({ length: count }, (_, index) => {
      const answer = sequence.slice(0, index + 1)
      return wrongAt === index + 1 ? answer.map((symbol, position) => (position === answer.length - 1 ? (symbol + 1) % 4 : symbol)) : answer
    })
  return { run: started.run, sequence, rounds }
}

describe('starting', () => {
  test('syncs games, limits runs and expires an older open run', () => {
    const { db, a } = world()
    syncMinigames(db)
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM minigames WHERE active = 1')?.n).toBe(2)
    expect(codeOf(() => startRun(db, a, 'nope', T0))).toBe('unknown_game')

    const first = startRun(db, a, 'quick-peck', T0)
    startRun(db, a, 'quick-peck', T0 + 1000)
    expect(db.get<{ status: string }>('SELECT status FROM minigame_runs WHERE id = ?', first.run)?.status).toBe('expired')
    for (let index = 0; index < 28; index++) startRun(db, a, 'nest-memory', T0 + 2000 + index)
    expect(codeOf(() => startRun(db, a, 'nest-memory', T0 + 5000))).toBe('too_many_runs')
    expect(startRun(db, a, 'nest-memory', T0 + DAY).run).toBeString()
  })
})

describe('nest memory', () => {
  test('scores rounds, pays, and rejects impossible proofs', () => {
    const { db, a, b } = world()
    const game = memoryRun(db, a, T0)
    const done = submitRun(db, a, game.run, { ...none, answers: game.rounds(6, 6) }, T0 + 5 * MINUTE)
    expect(done).toEqual({ status: 'validated', score: 5, reward: 10, capped: false })
    expect(wallet(db, a)?.balance).toBe(10)
    expect(codeOf(() => submitRun(db, a, game.run, none, T0 + 6 * MINUTE))).toBe('closed')

    const mine = memoryRun(db, a, T0 + 10)
    expect(codeOf(() => submitRun(db, b, mine.run, none, T0 + 5 * MINUTE))).toBe('not_found')
    expect(submitRun(db, a, mine.run, { ...none, answers: mine.rounds(5) }, T0 + 20).status).toBe('rejected')

    const wrongOrder = memoryRun(db, a, T0 + 30)
    expect(submitRun(db, a, wrongOrder.run, { ...none, answers: [...wrongOrder.rounds(3, 2), wrongOrder.rounds(3)[2] ?? []] }, T0 + 5 * MINUTE).status).toBe('rejected')
    const badLength = memoryRun(db, a, T0 + 40)
    expect(submitRun(db, a, badLength.run, { ...none, answers: [[0, 0]] }, T0 + 5 * MINUTE).status).toBe('rejected')
    const empty = memoryRun(db, a, T0 + 50)
    expect(submitRun(db, a, empty.run, none, T0 + 5 * MINUTE).status).toBe('rejected')
    expect(wallet(db, a)?.balance).toBe(10)

    const late = memoryRun(db, a, T0 + 60)
    expect(submitRun(db, a, late.run, { ...none, answers: late.rounds(2) }, T0 + 11 * MINUTE).status).toBe('expired')
  })

  test('daily earnings are capped across runs and reset the next day', () => {
    const { db, a } = world()
    const perfect = (now: number) => {
      const game = memoryRun(db, a, now)
      return submitRun(db, a, game.run, { ...none, answers: game.rounds(30) }, now + 10 * MINUTE)
    }
    expect(perfect(T0)).toMatchObject({ score: 30, reward: 30, capped: false })
    expect(perfect(T0 + 20 * MINUTE)).toMatchObject({ reward: 30, capped: false })
    expect(perfect(T0 + 40 * MINUTE)).toMatchObject({ status: 'validated', reward: 0, capped: true })
    expect(earnedToday(db, a, T0 + 60 * MINUTE)).toBe(MINIGAME_DAILY_CAP)
    expect(wallet(db, a)?.balance).toBe(MINIGAME_DAILY_CAP)
    expect(perfect(T0 + DAY)).toMatchObject({ reward: 30 })
  })
})

describe('quick peck', () => {
  test('scores by average reaction and refuses superhuman times', () => {
    const { db, a } = world()
    const started = startRun(db, a, 'quick-peck', T0)
    const delays = (started.data as { delays: number[] }).delays
    expect(delays).toHaveLength(8)
    const total = delays.reduce((sum, delay) => sum + delay, 0)
    const reactions = delays.map(() => 250)
    expect(submitRun(db, a, started.run, { ...none, reactions }, T0 + total + 2500)).toEqual({ status: 'validated', score: 750, reward: 15, capped: false })

    for (const bad of [delays.map(() => 50), reactions.slice(1)]) {
      const run = startRun(db, a, 'quick-peck', T0 + 10)
      expect(submitRun(db, a, run.run, { ...none, reactions: bad }, T0 + 60_000).status).toBe('rejected')
    }
    const rushed = startRun(db, a, 'quick-peck', T0 + 20)
    expect(submitRun(db, a, rushed.run, { ...none, reactions }, T0 + 21).status).toBe('rejected')
    expect(gameOf('quick-peck')?.reward(1000)).toBe(20)
  })
})

describe('boards and expiry', () => {
  test('rank best scores per bird for each period and hide banned birds', () => {
    const { db, a, b } = world()
    const play = (user: string, now: number, rounds: number) => {
      const game = memoryRun(db, user, now)
      submitRun(db, user, game.run, { ...none, answers: game.rounds(rounds, rounds + 1 <= 30 ? rounds + 1 : 0) }, now + 10 * MINUTE)
    }
    play(a, T0 - 3 * DAY, 9)
    play(a, T0, 4)
    play(b, T0, 6)
    const day = board(db, 'nest-memory', 'day', T0 + 20 * MINUTE)
    expect(day.map((row) => [row.handle, row.score])).toEqual([['bravo', 6], ['alpha', 4]])
    expect(board(db, 'nest-memory', 'all', T0 + 20 * MINUTE)[0]).toMatchObject({ handle: 'alpha', score: 9 })
    expect(board(db, 'quick-peck', 'all', T0)).toEqual([])
    db.run("UPDATE users SET status = 'banned' WHERE id = ?", b)
    expect(board(db, 'nest-memory', 'day', T0 + 20 * MINUTE).map((row) => row.handle)).toEqual(['alpha'])
  })

  test('the hourly job expires abandoned runs', () => {
    const { db, a } = world()
    const run = startRun(db, a, 'nest-memory', T0)
    expect(expireRuns(db, T0 + 5 * MINUTE)).toBe(0)
    expect(expireRuns(db, T0 + 11 * MINUTE)).toBe(1)
    expect(db.get<{ status: string }>('SELECT status FROM minigame_runs WHERE id = ?', run.run)?.status).toBe('expired')
  })
})