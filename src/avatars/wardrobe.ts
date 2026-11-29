import type { ArtManifest } from '../art/scan.ts'
import { slots } from '../art/types.ts'
import type { Db } from '../db/database.ts'

export type WardrobeErrorCode = 'unknown_cosmetic' | 'unknown_slot' | 'not_owned' | 'species_locked'

export class WardrobeError extends Error {
  readonly code: WardrobeErrorCode

  constructor(code: WardrobeErrorCode) {
    super(code)
    this.name = 'WardrobeError'
    this.code = code
  }
}

export type InventoryItem = {
  id: string
  slot: string
  rarity: string
  name: string
  equipped: boolean
  art: string | null
}

export function loadout(db: Db, userId: string): { slot: string; id: string }[] {
  return db.all<{ slot: string; id: string }>(
    `SELECT l.slot, l.cosmetic_id AS id FROM avatar_loadouts l
     JOIN cosmetics c ON c.id = l.cosmetic_id WHERE l.user_id = ? AND c.status = 'active'`,
    userId
  )
}

export function inventory(db: Db, art: ArtManifest, userId: string): InventoryItem[] {
  const order = new Map<string, number>(slots.map((slot, index): [string, number] => [slot, index]))
  const rows = db.all<{ id: string; slot: string; rarity: string; data: string; equipped: number }>(
    `SELECT c.id, c.slot, c.rarity, c.data,
            EXISTS (SELECT 1 FROM avatar_loadouts l WHERE l.user_id = uc.user_id AND l.cosmetic_id = c.id) AS equipped
     FROM user_cosmetics uc JOIN cosmetics c ON c.id = uc.cosmetic_id
     WHERE uc.user_id = ? AND c.status = 'active'`,
    userId
  )
  return rows
    .map((row): InventoryItem => ({
      id: row.id,
      slot: row.slot,
      rarity: row.rarity,
      name: (JSON.parse(row.data) as { name?: string }).name ?? row.id,
      equipped: row.equipped === 1,
      art: art.byId.get(row.id)?.src ?? null
    }))
    .sort((a, b) => (order.get(a.slot) ?? 99) - (order.get(b.slot) ?? 99) || a.name.localeCompare(b.name))
}

export function equip(db: Db, userId: string, cosmeticId: string): void {
  db.transaction((tx) => {
    const cosmetic = tx.get<{ slot: string; speciesId: string | null }>(
      "SELECT slot, species_id AS speciesId FROM cosmetics WHERE id = ? AND status = 'active'",
      cosmeticId
    )
    if (!cosmetic) throw new WardrobeError('unknown_cosmetic')
    if (tx.get('SELECT 1 AS owned FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', userId, cosmeticId) === null) {
      throw new WardrobeError('not_owned')
    }
    if (cosmetic.speciesId !== null) {
      const profile = tx.get<{ speciesId: string }>('SELECT species_id AS speciesId FROM profiles WHERE user_id = ?', userId)
      if (profile?.speciesId !== cosmetic.speciesId) throw new WardrobeError('species_locked')
    }
    tx.run(
      `INSERT INTO avatar_loadouts (user_id, slot, cosmetic_id) VALUES (?, ?, ?)
       ON CONFLICT(user_id, slot) DO UPDATE SET cosmetic_id = excluded.cosmetic_id`,
      userId, cosmetic.slot, cosmeticId
    )
  })
}

export function unequip(db: Db, userId: string, slot: string): void {
  if (!(slots as readonly string[]).includes(slot)) throw new WardrobeError('unknown_slot')
  db.run('DELETE FROM avatar_loadouts WHERE user_id = ? AND slot = ?', userId, slot)
}