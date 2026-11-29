export type MessageErrorCode =
  | 'self' | 'unknown_user' | 'blocked' | 'closed' | 'not_found' | 'not_member' | 'forbidden' | 'accept_first'
  | 'declined' | 'request_limit' | 'empty' | 'too_long' | 'bad_text' | 'media_invalid' | 'title_invalid'
  | 'group_size' | 'edit_window' | 'bad_reaction'

export class MessageError extends Error {
  readonly code: MessageErrorCode

  constructor(code: MessageErrorCode) {
    super(code)
    this.name = 'MessageError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  self: 'You cannot message yourself.',
  unknown_user: 'No bird with that handle.',
  blocked: 'You cannot message this bird.',
  closed: 'This bird is not accepting messages from you.',
  not_found: 'That conversation or message could not be found.',
  not_member: 'You are not part of this conversation.',
  forbidden: 'You cannot do that here.',
  accept_first: 'Accept the request before replying.',
  declined: 'This bird declined your request.',
  request_limit: 'You can send 3 messages until they accept your request.',
  empty: 'Write something or attach a file.',
  too_long: 'Messages can be up to 2000 characters.',
  bad_text: 'That text contains characters we cannot accept.',
  media_invalid: 'Attach one of your own finished uploads that you have not used yet.',
  title_invalid: 'Group names need 1 to 60 characters.',
  group_size: 'Groups need 2 to 50 birds.',
  edit_window: 'Messages can only be edited for 15 minutes.',
  bad_reaction: 'Unknown reaction.'
}

export const messageText = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))