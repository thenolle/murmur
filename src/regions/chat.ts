import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { NestError } from '../nests/service.ts'
import { regionName } from './query.ts'

export function joinRegionChat(db: Db, userId: string, slug: string, now: number = Date.now()): string {
  return db.transaction((tx) => {
    if (tx.get('SELECT 1 AS found FROM regions WHERE id = ?', slug) === null) throw new NestError('not_found')
    if (tx.get("SELECT 1 AS found FROM profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? AND u.status = 'active'", userId) === null) throw new NestError('forbidden')
    const chat = tx.get<{ id: string }>("SELECT id FROM conversations WHERE kind = 'region' AND region_id = ?", slug)
    const id = chat?.id ?? newId(now)
    if (!chat) tx.run("INSERT INTO conversations (id, kind, title, region_id, created_at) VALUES (?, 'region', ?, ?, ?)", id, regionName(slug), slug, now)
    tx.run(
      `INSERT INTO conversation_members (conversation_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', 'active', ?)
       ON CONFLICT(conversation_id, user_id) DO UPDATE SET status = 'active'`,
      id, userId, now
    )
    return id
  })
}

export function leaveRegionChat(db: Db, userId: string, slug: string): void {
  db.run(
    `UPDATE conversation_members SET status = 'left' WHERE user_id = ? AND conversation_id IN (SELECT id FROM conversations WHERE kind = 'region' AND region_id = ?)`,
    userId, slug
  )
}