import { describe, expect, test } from 'bun:test'
import { AppError } from '../../src/runtime/errors.ts'
import { readCapped, readJson } from '../../src/security/body.ts'

const post = (body: string, type = 'application/json'): Request =>
  new Request('http://x.test', { method: 'POST', body, headers: { 'content-type': type } })

describe('body helpers', () => {
  test('caps oversized bodies', async () => {
    await expect(readCapped(post('x'.repeat(100)), 10)).rejects.toBeInstanceOf(AppError)
  })

  test('reads valid json', async () => {
    expect(await readJson(post('{"a":1}'))).toEqual({ a: 1 })
  })

  test('rejects wrong content type and broken json', async () => {
    await expect(readJson(post('{"a":1}', 'text/plain'))).rejects.toBeInstanceOf(AppError)
    await expect(readJson(post('{oops'))).rejects.toBeInstanceOf(AppError)
  })
})