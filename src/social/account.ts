import type { Db } from '../db/database.ts'
import { audit } from '../runtime/audit.ts'

type AccountErrorCode = 'handle_mismatch' | 'is_admin' | 'owns_nests' | 'not_active' | 'not_found'

export class AccountError extends Error {
  readonly code: AccountErrorCode

  constructor(code: AccountErrorCode) {
    super(code)
    this.name = 'AccountError'
    this.code = code
  }
}

const sections: readonly { name: string; sql: string }[] = [
  { name: 'account', sql: 'SELECT id, email, role, status, created_at, last_seen_at FROM users WHERE id = ?' },
  { name: 'profile', sql: 'SELECT handle, display_name, species_id, bird_index, rebirth_count, species_changed, bio, locale, visibility, created_at, updated_at FROM profiles WHERE user_id = ?' },
  { name: 'privacy', sql: 'SELECT key, value FROM privacy_settings WHERE user_id = ?' },
  { name: 'preferences', sql: 'SELECT key, value FROM preferences WHERE user_id = ?' },
  { name: 'following', sql: 'SELECT p.handle, f.status, f.created_at FROM follows f JOIN profiles p ON p.user_id = f.followee_id WHERE f.follower_id = ?' },
  { name: 'followers', sql: 'SELECT p.handle, f.status, f.close, f.created_at FROM follows f JOIN profiles p ON p.user_id = f.follower_id WHERE f.followee_id = ?' },
  { name: 'lists', sql: 'SELECT id, name, description, visibility, created_at FROM lists WHERE owner_id = ?' },
  { name: 'list_members', sql: 'SELECT m.list_id, p.handle FROM list_members m JOIN lists l ON l.id = m.list_id JOIN profiles p ON p.user_id = m.user_id WHERE l.owner_id = ?' },
  { name: 'blocked', sql: 'SELECT p.handle, b.created_at FROM blocks b JOIN profiles p ON p.user_id = b.blocked_id WHERE b.blocker_id = ?' },
  { name: 'muted', sql: 'SELECT p.handle, m.expires_at, m.created_at FROM mutes m JOIN profiles p ON p.user_id = m.muted_id WHERE m.user_id = ?' },
  { name: 'muted_words', sql: 'SELECT phrase, whole_word, expires_at, created_at FROM muted_words WHERE user_id = ?' },
  { name: 'media', sql: 'SELECT id, kind, mime, bytes, width, height, duration_ms, alt_text, created_at FROM media WHERE owner_id = ?' },
  { name: 'cosmetics', sql: 'SELECT cosmetic_id, source, acquired_at FROM user_cosmetics WHERE user_id = ?' },
  { name: 'loadout', sql: 'SELECT slot, cosmetic_id FROM avatar_loadouts WHERE user_id = ?' },
  { name: 'stats', sql: 'SELECT key, value FROM user_stats WHERE user_id = ?' },
  { name: 'life_list', sql: 'SELECT species_id, source, note, first_seen_at FROM life_list WHERE user_id = ?' },
  { name: 'journeys', sql: 'SELECT season_id, from_region_id, to_region_id, departs_at, arrives_at, status FROM journeys WHERE user_id = ?' },
  { name: 'minigame_runs', sql: 'SELECT game_id, status, score, reward, started_at, finished_at FROM minigame_runs WHERE user_id = ?' },
  { name: 'event_rsvps', sql: 'SELECT event_id, status, checked_in_at, created_at FROM event_rsvps WHERE user_id = ?' },
  { name: 'wallet', sql: 'SELECT balance, lifetime_earned FROM wallets WHERE user_id = ?' },
  { name: 'feather_ledger', sql: 'SELECT delta, balance_after, reason, ref_type, ref_id, created_at FROM feather_ledger WHERE user_id = ? ORDER BY created_at' },
  { name: 'notifications', sql: 'SELECT kind, ref_type, ref_id, data, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at' },
  { name: 'stories', sql: 'SELECT id, text, audience, created_at, expires_at FROM stories WHERE author_id = ?' },
  { name: 'species_proposals', sql: 'SELECT id, kind, species_id, payload, status, created_at FROM species_proposals WHERE author_id = ?' },
  { name: 'nest_memberships', sql: 'SELECT n.slug, m.role, m.status, m.joined_at FROM nest_members m JOIN nests n ON n.id = m.nest_id WHERE m.user_id = ?' },
  { name: 'messages_sent', sql: 'SELECT conversation_id, body, created_at FROM messages WHERE sender_id = ? AND deleted_at IS NULL ORDER BY id' },
  { name: 'sessions', sql: 'SELECT created_at, last_used_at, expires_at, revoked_at, user_agent FROM sessions WHERE user_id = ?' },
  { name: 'activity_log', sql: 'SELECT action, target_type, target_id, data, created_at FROM audit_log WHERE actor_id = ? ORDER BY created_at' }
]

export function exportUserData(db: Db, userId: string, now: number = Date.now()): { format: string; exportedAt: string; data: Record<string, unknown[]> } {
  const data: Record<string, unknown[]> = {}
  for (const section of sections) data[section.name] = db.all<unknown>(section.sql, userId)
  audit(db, { actorId: userId, action: 'account.export' }, now)
  return { format: 'murmur-export-1', exportedAt: new Date(now).toISOString(), data }
}

export function deleteAccount(db: Db, userId: string, confirmHandle: string, now: number = Date.now()): string[] {
  return db.transaction((tx) => {
    const row = tx.get<{ handle: string; role: string; status: string }>(
      'SELECT p.handle, u.role, u.status FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ?',
      userId
    )
    if (!row) throw new AccountError('not_found')
    if (row.handle !== confirmHandle.trim().toLowerCase()) throw new AccountError('handle_mismatch')
    if (row.role === 'admin') throw new AccountError('is_admin')
    if (row.status !== 'active') throw new AccountError('not_active')
    if (tx.get('SELECT 1 AS found FROM nests WHERE owner_id = ? AND deleted_at IS NULL', userId) !== null) throw new AccountError('owns_nests')

    const media = tx.all<{ id: string }>('SELECT id FROM media WHERE owner_id = ?', userId).map((m) => m.id)
    const messageMedia = tx.all<{ id: string }>('SELECT media_id AS id FROM messages WHERE sender_id = ? AND media_id IS NOT NULL', userId).map((row) => row.id)
    const storyMedia = tx.all<{ id: string }>('SELECT media_id AS id FROM stories WHERE author_id = ? AND media_id IS NOT NULL', userId).map((row) => row.id)
    audit(tx, { actorId: userId, action: 'account.delete' }, now)
    tx.run('DELETE FROM nests WHERE owner_id = ? AND deleted_at IS NOT NULL', userId)
    tx.run('DELETE FROM messages WHERE sender_id = ?', userId)
    tx.run('DELETE FROM users WHERE id = ?', userId)
    return [...new Set([...media, ...messageMedia, ...storyMedia])]
  })
}