import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'

export interface AuditEntry {
  readonly actorId: string | null
  readonly action: string
  readonly targetType?: string
  readonly targetId?: string
  readonly data?: Record<string, unknown>
  readonly ipHash?: string | null
}

export function audit(db: Db, entry: AuditEntry, now: number = Date.now()): void {
  db.run(
    'INSERT INTO audit_log (id, actor_id, action, target_type, target_id, data, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    newId(now),
    entry.actorId,
    entry.action,
    entry.targetType ?? null,
    entry.targetId ?? null,
    JSON.stringify(entry.data ?? {}),
    entry.ipHash ?? null,
    now
  )
}