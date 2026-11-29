type ModerationErrorCode = 'unknown_target' | 'bad_reason' | 'bad_input' | 'too_many' | 'duplicate' | 'not_found' | 'forbidden' | 'rank' | 'closed'

export class ModerationError extends Error {
  readonly code: ModerationErrorCode

  constructor(code: ModerationErrorCode) {
    super(code)
    this.name = 'ModerationError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  unknown_target: 'That cannot be reported.',
  bad_reason: 'Pick one of the listed reasons.',
  bad_input: 'Check the form: reasons need 3 to 300 characters and the amounts must be in range.',
  too_many: 'You can send 20 reports a day.',
  duplicate: 'You already did that.',
  not_found: 'That could not be found.',
  forbidden: 'You cannot do that.',
  rank: 'You cannot act on someone of equal or higher rank.',
  closed: 'That is already decided.'
}

export const moderationText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))