import { AppError } from '../runtime/errors.ts'
import { validate } from '../runtime/validate.ts'
import type { Schema } from '../runtime/validate.ts'
import type { Middleware } from './types.ts'

export async function readCapped(request: Request, max: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > max) throw new AppError('payload_too_large', 'Request body is too large')
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel()
      throw new AppError('payload_too_large', 'Request body is too large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

export async function readJson(request: Request, max = 65_536): Promise<unknown> {
  const type = (request.headers.get('content-type') ?? '').toLowerCase()
  if (!type.startsWith('application/json')) throw new AppError('unsupported_media_type', 'Expected application/json')
  const bytes = await readCapped(request, max)
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new AppError('bad_request', 'Body is not valid JSON')
  }
}

export async function readBody<T>(request: Request, schema: Schema<T>, max?: number): Promise<T> {
  return validate(schema, await readJson(request, max))
}

export interface BodyRule {
  readonly prefix: string
  readonly max: number
}

export function bodyLimit(rules: readonly BodyRule[], fallback: number): Middleware {
  return (context, next) => {
    const declared = Number(context.request.headers.get('content-length') ?? '0')
    const rule = rules.find((candidate) => context.url.pathname.startsWith(candidate.prefix))
    const max = rule?.max ?? fallback
    if (Number.isFinite(declared) && declared > max) throw new AppError('payload_too_large', 'Request body is too large')
    return next()
  }
}

export async function readForm<T>(request: Request, schema: Schema<T>, max = 65_536): Promise<T> {
  const type = (request.headers.get('content-type') ?? '').toLowerCase()
  if (!type.startsWith('application/x-www-form-urlencoded')) {
    throw new AppError('unsupported_media_type', 'Expected a form submission')
  }
  const bytes = await readCapped(request, max)
  return validate(schema, Object.fromEntries(new URLSearchParams(new TextDecoder().decode(bytes))))
}