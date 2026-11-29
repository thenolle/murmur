import { describe, expect, test } from 'bun:test'
import { AppError } from '../../src/runtime/errors.ts'
import { v, validate } from '../../src/runtime/validate.ts'

const schema = v.object({
  name: v.string({ min: 3, max: 5 }),
  age: v.optional(v.int({ min: 0 })),
  kind: v.oneOf(['a', 'b'] as const),
  tags: v.array(v.string(), { max: 2 })
})

describe('validate', () => {
  test('returns typed, trimmed data', () => {
    const result = validate(schema, { name: ' abcd ', kind: 'b', tags: ['x'] })
    expect(result).toEqual({ name: 'abcd', age: undefined, kind: 'b', tags: ['x'] })
  })

  test('reports every issue, including unknown fields', () => {
    try {
      validate(schema, { name: 'a', kind: 'z', tags: ['1', '2', '3'], extra: 1 })
      throw new Error('expected failure')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect(((error as AppError).details?.issues as string[]).length).toBe(4)
    }
  })

  test('rejects non-objects', () => {
    expect(() => validate(schema, 'nope')).toThrow(AppError)
  })
})