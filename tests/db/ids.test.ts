import { describe, expect, test } from 'bun:test'
import { idTime, isId, newId, resetIdClock } from '../../src/db/ids.ts'

describe('ids', () => {
  test('are 26 valid characters', () => {
    const id = newId()
    expect(id).toHaveLength(26)
    expect(isId(id)).toBe(true)
    expect(isId('nope')).toBe(false)
  })

  test('are unique and strictly increasing within the same millisecond', () => {
    const now = Date.now()
    const ids = Array.from({ length: 5000 }, () => newId(now))
    expect(new Set(ids).size).toBe(5000)
    expect([...ids].sort()).toEqual(ids)
  })

  test('encode their creation time', () => {
    resetIdClock()
    expect(Math.abs(idTime(newId()) - Date.now())).toBeLessThan(5000)
  })
})