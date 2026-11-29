import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { audit } from '../runtime/audit.ts'
import { AppError } from '../runtime/errors.ts'
import { hmacHex } from '../security/crypto.ts'
import type { Keys } from '../security/crypto.ts'
import type { GoogleClaims } from './google.ts'
import type { AuthUser } from './viewer.ts'

export function identityHash(keys: Keys, sub: string): string {
  return hmacHex(keys.identity, `google:${sub}`)
}

export interface SignInResult {
  readonly user: AuthUser
  readonly created: boolean
}

export function signInWithGoogle(
  db: Db,
  keys: Keys,
  adminEmail: string | null,
  claims: GoogleClaims,
  now: number = Date.now()
): SignInResult {
  const subHash = identityHash(keys, claims.sub)
  const wantsAdmin = adminEmail !== null && claims.email.toLowerCase() === adminEmail.toLowerCase()

  return db.transaction((tx) => {
    const adminExists = tx.get<{ found: number }>("SELECT 1 AS found FROM users WHERE role = 'admin' LIMIT 1") !== null
    const existing = tx.get<AuthUser>('SELECT id, email, role, status FROM users WHERE google_sub_hash = ?', subHash)

    if (!existing) {
      const id = newId(now)
      const role = wantsAdmin && !adminExists ? 'admin' : 'user'
      try {
        tx.run(
          'INSERT INTO users (id, google_sub_hash, email, email_verified, role, status, created_at, last_seen_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)',
          id,
          subHash,
          claims.email,
          role,
          'onboarding',
          now,
          now
        )
      } catch {
        throw new AppError('conflict', 'An account with this email already exists')
      }
      audit(tx, { actorId: id, action: 'user.create', targetType: 'user', targetId: id, data: { role } }, now)
      return { user: { id, email: claims.email, role, status: 'onboarding' }, created: true }
    }

    if (existing.status === 'banned' || existing.status === 'deleted') {
      throw new AppError('forbidden', 'This account cannot sign in')
    }

    let email = existing.email
    if (email !== claims.email) {
      try {
        tx.run('UPDATE users SET email = ? WHERE id = ?', claims.email, existing.id)
        email = claims.email
      } catch {
        // Another account owns this address; keep the old one.
      }
    }

    let role = existing.role
    if (wantsAdmin && role !== 'admin' && !adminExists) {
      tx.run("UPDATE users SET role = 'admin' WHERE id = ?", existing.id)
      audit(tx, { actorId: existing.id, action: 'user.promote_admin', targetType: 'user', targetId: existing.id }, now)
      role = 'admin'
    }

    tx.run('UPDATE users SET last_seen_at = ? WHERE id = ?', now, existing.id)
    return { user: { id: existing.id, email, role, status: existing.status }, created: false }
  })
}