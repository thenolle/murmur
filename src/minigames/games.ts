import type { Db } from '../db/database.ts'

export type Proof = { answers: number[][] | undefined; reactions: number[] | undefined }

export type Game = {
  id: string
  title: string
  blurb: string
  publicData(seed: string): unknown
  score(seed: string, proof: Proof, elapsedMs: number): number | null
  reward(score: number): number
}

function rng(seed: string): () => number {
  let state = Number(BigInt.asUintN(32, BigInt(Bun.hash(seed))))
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)

const sequenceFor = (seed: string): number[] => {
  const next = rng(seed)
  return Array.from({ length: 30 }, () => Math.floor(next() * 4))
}

const delaysFor = (seed: string): number[] => {
  const next = rng(`${seed}:delays`)
  return Array.from({ length: 8 }, () => 700 + Math.floor(next() * 1800))
}

export const games: readonly Game[] = [
  {
    id: 'nest-memory',
    title: 'Nest memory',
    blurb: 'Repeat the growing song. Every round adds one more note.',
    publicData: (seed) => ({ sequence: sequenceFor(seed) }),
    score(seed, proof, elapsedMs) {
      const answers = proof.answers
      if (answers === undefined || answers.length < 1) return null
      const sequence = sequenceFor(seed)
      const fastEnough = elapsedMs >= ((answers.length * (answers.length + 1)) / 2) * 300
      let rounds = 0
      for (const [index, answer] of answers.entries()) {
        if (answer.length !== index + 1) return null
        if (answer.some((symbol, position) => symbol !== sequence[position])) {
          return index === answers.length - 1 && fastEnough ? rounds : null
        }
        rounds = index + 1
      }
      return fastEnough ? rounds : null
    },
    reward: (score) => Math.min(30, score * 2)
  },
  {
    id: 'quick-peck',
    title: 'Quick peck',
    blurb: 'Wait for the signal, then peck as fast as you can. Eight times.',
    publicData: (seed) => ({ delays: delaysFor(seed) }),
    score(seed, proof, elapsedMs) {
      const delays = delaysFor(seed)
      const reactions = proof.reactions
      if (reactions === undefined || reactions.length !== delays.length) return null
      if (!reactions.every((reaction) => reaction >= 100 && reaction <= 3000)) return null
      if (elapsedMs < (sum(delays) + sum(reactions)) * 0.9) return null
      return Math.max(0, 1000 - Math.round(sum(reactions) / reactions.length))
    },
    reward: (score) => Math.min(20, Math.floor(score / 50))
  }
]

export const gameOf = (id: string): Game | undefined => games.find((game) => game.id === id)

export function syncMinigames(db: Db): void {
  db.transaction((tx) => {
    for (const game of games) {
      tx.run("INSERT INTO minigames (id, name_key, config, active) VALUES (?, ?, '{}', 1) ON CONFLICT(id) DO UPDATE SET active = 1", game.id, `minigame.${game.id}`)
    }
    tx.run('UPDATE minigames SET active = 0 WHERE id NOT IN (SELECT value FROM json_each(?))', JSON.stringify(games.map((game) => game.id)))
  })
}