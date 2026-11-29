const messages: Record<string, string> = {
  name_invalid: 'List names need 1 to 60 characters.',
  description_invalid: 'Descriptions can be up to 300 characters.',
  visibility_invalid: 'Pick private or public.',
  too_many: 'You can have up to 20 lists.',
  full: 'A list can hold up to 500 birds.',
  not_found: 'That list could not be found.',
  unknown_user: 'No bird with that handle.',
  blocked: 'You cannot add that bird.'
}

export const listMessage = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))