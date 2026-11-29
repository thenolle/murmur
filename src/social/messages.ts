const messages: Record<string, string> = {
  self: 'You cannot do that to yourself.',
  unknown_user: 'That bird could not be found.',
  blocked: 'You cannot interact with this bird.',
  closed: 'This bird is not accepting followers.',
  no_request: 'There is no matching request from that bird.',
  word_invalid: 'Muted words need 1 to 80 characters.',
  name_invalid: 'Names need 1 to 40 characters, with at least one letter or number.',
  bio_invalid: 'Bios can be up to 500 characters.',
  visibility_invalid: 'Pick public, flock or private.',
  handle_mismatch: 'Type your handle exactly to confirm.',
  is_admin: 'The admin account cannot be deleted from here.',
  owns_nests: 'Hand over or delete your nests first.',
  not_active: 'This account cannot be deleted right now.',
  not_found: 'Nothing to delete.'
}

export function socialMessage(code: string | null): string | null {
  return code === null ? null : (messages[code] ?? null)
}