import { sha256Hex } from '../security/crypto.ts'

function prng(seed: string): () => number {
  let state = Number.parseInt(seed.slice(0, 8), 16) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function proposeNames(pool: readonly string[], userId: string, speciesId: string, round: number, count = 6): string[] {
  if (pool.length === 0) return []
  const order = [...pool].sort()
  const random = prng(sha256Hex(`murmur:names:${userId}:${speciesId}`))
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const swap = order[i] ?? ''
    order[i] = order[j] ?? ''
    order[j] = swap
  }
  const size = Math.min(count, order.length)
  const start = (Math.max(0, round) * count) % order.length
  return Array.from({ length: size }, (_, offset) => order[(start + offset) % order.length] ?? '')
}