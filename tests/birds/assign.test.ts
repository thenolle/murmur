import { describe, expect, test } from 'bun:test'
import { birdIndex, individualFor } from '../../src/birds/assign.ts'
import { proposeNames } from '../../src/birds/names.ts'
import { checkHandle } from '../../src/birds/handles.ts'
import { pickLocale } from '../../src/birds/locale.ts'

describe('assignment', () => {
  test('is deterministic and stays inside the roster', () => {
    expect(birdIndex('hash', 'robin', 1000)).toBe(birdIndex('hash', 'robin', 1000))
    for (let i = 0; i < 200; i++) expect(birdIndex(`user-${i}`, 'robin', 37)).toBeLessThan(37)
  })

  test('spreads users across the roster', () => {
    const counts = new Array<number>(20).fill(0)
    for (let i = 0; i < 5000; i++) counts[birdIndex(`user-${i}`, 'wren', 20)] = (counts[birdIndex(`user-${i}`, 'wren', 20)] ?? 0) + 1
    for (const count of counts) {
      expect(count).toBeGreaterThan(125)
      expect(count).toBeLessThan(375)
    }
  })

  test('every generation gives a new bird', () => {
    let previous = birdIndex('hash', 'robin', 50, 0)
    for (let generation = 1; generation <= 20; generation++) {
      const next = birdIndex('hash', 'robin', 50, generation)
      expect(next).not.toBe(previous)
      previous = next
    }
  })

  test('individuals are stable and differ between indexes', () => {
    expect(individualFor('robin', 4)).toEqual(individualFor('robin', 4))
    expect(individualFor('robin', 4).seed).not.toBe(individualFor('robin', 5).seed)
  })
})

describe('names, handles, locale', () => {
  const pool = Array.from({ length: 30 }, (_, i) => `Name${i}`)

  test('proposals are deterministic, unique and cycle with rounds', () => {
    const first = proposeNames(pool, 'u1', 'robin', 0)
    expect(first).toEqual(proposeNames(pool, 'u1', 'robin', 0))
    expect(new Set(first).size).toBe(first.length)
    expect(proposeNames(pool, 'u1', 'robin', 1)).not.toEqual(first)
    expect(proposeNames(pool, 'u1', 'robin', 5)).toEqual(proposeNames(pool, 'u1', 'robin', 5))
    expect(proposeNames(pool, 'u2', 'robin', 0)).not.toEqual(first)
    expect(proposeNames([], 'u1', 'robin', 0)).toEqual([])
  })

  test('handle rules', () => {
    expect(checkHandle('nolly_7')).toBeNull()
    expect(checkHandle('No')).toBe('handle_invalid')
    expect(checkHandle('Has Space')).toBe('handle_invalid')
    expect(checkHandle('admin')).toBe('handle_reserved')
  })

  test('locale negotiation falls back safely', () => {
    expect(typeof pickLocale(null)).toBe('string')
    expect(pickLocale('xx-YY,xx;q=0.9')).toBe(pickLocale(null))
  })
})