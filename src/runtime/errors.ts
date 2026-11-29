export type ErrorCode =
  | 'bad_request'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'unavailable'
  | 'internal'

const statusByCode: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  internal: 500,
  unavailable: 503
}

export class AppError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly details: Record<string, unknown> | undefined

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.status = statusByCode[code]
    this.details = details
  }
}

export interface ErrorBody {
  readonly error: { readonly code: ErrorCode; readonly message: string; readonly details?: Record<string, unknown> }
}

export function toErrorBody(error: unknown, development: boolean): { status: number; body: ErrorBody } {
  if (error instanceof AppError) {
    const base = { code: error.code, message: error.message }
    return { status: error.status, body: { error: error.details ? { ...base, details: error.details } : base } }
  }
  const message = development && error instanceof Error ? error.message : 'Something went wrong'
  return { status: 500, body: { error: { code: 'internal', message } } }
}

export function errorResponse(error: unknown, development: boolean): Response {
  const { status, body } = toErrorBody(error, development)
  const headers = new Headers()
  if (error instanceof AppError && error.code === 'rate_limited') {
    const retry = error.details?.retryAfter
    if (typeof retry === 'number') headers.set('retry-after', String(retry))
  }
  return Response.json(body, { status, headers })
}