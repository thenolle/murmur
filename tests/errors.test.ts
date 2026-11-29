import { describe, expect, test } from 'bun:test'
import { AppError, toErrorBody } from '../src/runtime/errors.ts'

describe('toErrorBody', () => {
  test('maps AppError codes to statuses', () => {
    const { status, body } = toErrorBody(new AppError('forbidden', 'Nope'), false)
    expect(status).toBe(403)
    expect(body.error.code).toBe('forbidden')
  })

  test('hides unknown error messages in production', () => {
    const { status, body } = toErrorBody(new Error('secret db path'), false)
    expect(status).toBe(500)
    expect(body.error.message).toBe('Something went wrong')
  })

  test('shows them in development', () => {
    expect(toErrorBody(new Error('boom'), true).body.error.message).toBe('boom')
  })
})