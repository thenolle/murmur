export type PostErrorCode =
  | 'empty' | 'too_long' | 'bad_text' | 'title_invalid' | 'poll_invalid' | 'not_found' | 'forbidden'
  | 'bad_visibility' | 'edit_window' | 'poll_closed' | 'already_voted' | 'bad_option' | 'not_hatched'
  | 'media_invalid'

export class PostError extends Error {
  readonly code: PostErrorCode

  constructor(code: PostErrorCode) {
    super(code)
    this.name = 'PostError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  empty: 'Write something first.',
  too_long: 'That is too long.',
  bad_text: 'That text contains characters we cannot accept.',
  title_invalid: 'Articles need a title of 1 to 200 characters.',
  poll_invalid: 'Polls need 2 to 4 distinct options (up to 80 characters) and a duration of 5 minutes to 7 days.',
  not_found: 'That post could not be found.',
  forbidden: 'You cannot do that here.',
  bad_visibility: 'Pick who can see this. Mentioned-only posts need at least one mention.',
  edit_window: 'Posts can only be edited for 30 minutes.',
  poll_closed: 'This poll has closed.',
  already_voted: 'You already voted.',
  bad_option: 'Pick a valid option.',
  not_hatched: 'Hatch your bird first.',
  media_invalid: 'Attach up to 10 of your images, or one video, or one audio clip. Each upload can be used once.'
}

export function postMessage(code: string | null): string | null {
  return code === null ? null : (messages[code] ?? null)
}