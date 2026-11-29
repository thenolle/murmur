import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'

const audience = ['everyone', 'flock', 'nobody'] as const
const reveal = ['everyone', 'flock', 'me'] as const
const toggle = ['on', 'off'] as const

export const privacySettings = {
  'follow.who': { label: 'Who can follow me', values: ['everyone', 'approval'], fallback: 'everyone' },
  'dm.who': { label: 'Who can message me', values: audience, fallback: 'flock' },
  'mention.who': { label: 'Who can mention me', values: audience, fallback: 'everyone' },
  'reply.who': { label: 'Who can reply to me', values: audience, fallback: 'everyone' },
  'quote.who': { label: 'Who can quote me', values: audience, fallback: 'everyone' },
  'show.flock': { label: 'Who sees my flock counts', values: reveal, fallback: 'everyone' },
  'show.lifelist': { label: 'Who sees my life list', values: reveal, fallback: 'everyone' },
  'show.region': { label: 'Who sees my region', values: reveal, fallback: 'everyone' },
  'show.online': { label: 'Who sees when I am online', values: reveal, fallback: 'flock' },
  'find.search': { label: 'Appear in search', values: toggle, fallback: 'on' },
  'find.suggest': { label: 'Appear in suggestions', values: toggle, fallback: 'on' }
} as const

export type PrivacyKey = keyof typeof privacySettings
export const privacyKeys = Object.keys(privacySettings) as PrivacyKey[]

function isPrivacyKey(key: string): key is PrivacyKey {
  return Object.hasOwn(privacySettings, key)
}

function allowed(key: PrivacyKey, value: string): boolean {
  return (privacySettings[key].values as readonly string[]).includes(value)
}

export function getPrivacy(db: Db, userId: string): Record<PrivacyKey, string> {
  const result = Object.fromEntries(privacyKeys.map((key) => [key, privacySettings[key].fallback])) as Record<PrivacyKey, string>
  for (const row of db.all<{ key: string; value: string }>('SELECT key, value FROM privacy_settings WHERE user_id = ?', userId)) {
    if (isPrivacyKey(row.key) && allowed(row.key, row.value)) result[row.key] = row.value
  }
  return result
}

export function setPrivacy(db: Db, userId: string, patch: Record<string, string>, now: number = Date.now()): void {
  const entries = Object.entries(patch)
  for (const [key, value] of entries) {
    if (!isPrivacyKey(key)) throw new AppError('bad_request', `Unknown setting: ${key}`)
    if (!allowed(key, value)) throw new AppError('bad_request', `Invalid value for ${key}`)
  }
  db.transaction((tx) => {
    for (const [key, value] of entries) {
      tx.run(
        `INSERT INTO privacy_settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        userId, key, value, now
      )
    }
  })
}

export function privacyOptions(): { key: PrivacyKey; label: string; values: readonly string[] }[] {
  return privacyKeys.map((key) => ({ key, label: privacySettings[key].label, values: privacySettings[key].values }))
}