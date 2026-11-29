import type { Db } from '../db/database.ts'

export type NestSummary = { slug: string; name: string; description: string; visibility: string; region: string | null; members: number }
export type NestPage = NestSummary & {
  id: string; ownerHandle: string
  rules: { id: string; title: string; body: string }[]
  me: { role: string; status: string } | null
  chatId: string | null
}

const COUNT = "(SELECT COUNT(*) FROM nest_members m WHERE m.nest_id = n.id AND m.status = 'active')"

export function listNests(db: Db, viewerId: string | null, regionId: string | null): NestSummary[] {
  return db.all<NestSummary>(
    `SELECT n.slug, n.name, n.description, n.visibility, n.region_id AS region, ${COUNT} AS members FROM nests n
     WHERE n.deleted_at IS NULL AND (? IS NULL OR n.region_id = ?)
       AND (n.visibility != 'private' OR EXISTS (SELECT 1 FROM nest_members x WHERE x.nest_id = n.id AND x.user_id = ? AND x.status = 'active'))
     ORDER BY members DESC, n.name LIMIT 60`,
    regionId, regionId, viewerId ?? ''
  )
}

export function myNests(db: Db, userId: string): (NestSummary & { role: string; status: string })[] {
  return db.all(
    `SELECT n.slug, n.name, n.description, n.visibility, n.region_id AS region, ${COUNT} AS members, nm.role, nm.status
     FROM nest_members nm JOIN nests n ON n.id = nm.nest_id
     WHERE nm.user_id = ? AND nm.status IN ('active', 'pending') AND n.deleted_at IS NULL ORDER BY nm.status, n.name`,
    userId
  )
}

export function openNest(db: Db, viewerId: string | null, slug: string): NestPage | null {
  const row = db.get<NestSummary & { id: string; ownerHandle: string }>(
    `SELECT n.id, n.slug, n.name, n.description, n.visibility, n.region_id AS region, ${COUNT} AS members, p.handle AS ownerHandle
     FROM nests n JOIN profiles p ON p.user_id = n.owner_id WHERE n.slug = ? AND n.deleted_at IS NULL`,
    slug.trim().toLowerCase()
  )
  if (!row) return null
  const me = viewerId === null ? null : db.get<{ role: string; status: string }>('SELECT role, status FROM nest_members WHERE nest_id = ? AND user_id = ?', row.id, viewerId)
  if (row.visibility === 'private' && me?.status !== 'active') return null
  const chatId = me?.status === 'active' ? (db.get<{ id: string }>('SELECT id FROM conversations WHERE nest_id = ?', row.id)?.id ?? null) : null
  return { ...row, me, chatId, rules: db.all('SELECT id, title, body FROM nest_rules WHERE nest_id = ? ORDER BY position', row.id) }
}

export function nestMembers(db: Db, nestId: string): { handle: string; name: string; role: string; status: string }[] {
  return db.all(
    `SELECT p.handle, p.display_name AS name, m.role, m.status FROM nest_members m JOIN profiles p ON p.user_id = m.user_id
     WHERE m.nest_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, m.joined_at LIMIT 500`,
    nestId
  )
}