export type WorldErrorCode = 'not_found' | 'bad_note'

export class WorldError extends Error {
  readonly code: WorldErrorCode

  constructor(code: WorldErrorCode) {
    super(code)
    this.name = 'WorldError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  not_found: 'Nothing to change there. A journey can only be skipped before it starts.',
  bad_note: 'Notes can be up to 200 characters on a single line.'
}

export const worldText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))