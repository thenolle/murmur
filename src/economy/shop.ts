import type { ArtManifest } from '../art/scan.ts'
import { rebirthPriceFor } from '../avatars/catalog.ts'
import { grantCosmetic } from '../avatars/unlocks.ts'
import { rebirthBird } from '../birds/profiles.ts'
import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import { EconomyError, debit } from './wallet.ts'

export type ShopEntry = { id: string; name: string; slot: string; rarity: string; price: number; stock: number | null; owned: boolean; art: string | null }

export function shopList(db: Db, art: ArtManifest, userId: string, now: number = Date.now()): { items: ShopEntry[]; rebirth: { price: number; count: number } } {
  const rows = db.all<{ id: string; cosmeticId: string; slot: string; rarity: string; data: string; price: number; stock: number | null; owned: number }>(
    `SELECT si.id, c.id AS cosmeticId, c.slot, c.rarity, c.data, si.price, si.stock,
            EXISTS (SELECT 1 FROM user_cosmetics uc WHERE uc.user_id = ? AND uc.cosmetic_id = c.id) AS owned
     FROM shop_items si JOIN cosmetics c ON c.id = si.cosmetic_id
     WHERE si.active = 1 AND si.kind = 'cosmetic' AND c.status = 'active'
       AND (si.available_from IS NULL OR si.available_from <= ?) AND (si.available_until IS NULL OR si.available_until > ?)
       AND (c.species_id IS NULL OR c.species_id = (SELECT species_id FROM profiles WHERE user_id = ?))
     ORDER BY c.slot, si.price, c.id`,
    userId, now, now, userId
  )
  return {
    items: rows.map((row): ShopEntry => ({
      id: row.id, slot: row.slot, rarity: row.rarity, price: row.price, stock: row.stock, owned: row.owned === 1,
      name: (JSON.parse(row.data) as { name?: string }).name ?? row.cosmeticId, art: art.byId.get(row.cosmeticId)?.src ?? null
    })),
    rebirth: (() => {
      const count = db.get<{ n: number }>('SELECT rebirth_count AS n FROM profiles WHERE user_id = ?', userId)?.n ?? 0
      const active = db.get("SELECT 1 AS found FROM shop_items WHERE id = 'shop-rebirth' AND active = 1") !== null
      return { price: active ? rebirthPriceFor(count) : 0, count }
    })()
  }
}

export function buy(db: Db, userId: string, shopItemId: string, now: number = Date.now()): string {
  return db.transaction((tx) => {
    const item = tx.get<{ kind: string; cosmeticId: string | null; price: number; stock: number | null; from: number | null; until: number | null }>(
      'SELECT kind, cosmetic_id AS cosmeticId, price, stock, available_from AS "from", available_until AS until FROM shop_items WHERE id = ? AND active = 1', shopItemId
    )
    if (!item) throw new EconomyError('unknown')
    if ((item.from !== null && item.from > now) || (item.until !== null && item.until <= now)) throw new EconomyError('unavailable')
    if (item.stock !== null && item.stock <= 0) throw new EconomyError('sold_out')

    if (item.kind === 'cosmetic' && item.cosmeticId !== null) {
      const cosmetic = tx.get<{ speciesId: string | null }>("SELECT species_id AS speciesId FROM cosmetics WHERE id = ? AND status = 'active'", item.cosmeticId)
      if (!cosmetic) throw new EconomyError('unavailable')
      if (tx.get('SELECT 1 AS found FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?', userId, item.cosmeticId) !== null) throw new EconomyError('owned')
      if (cosmetic.speciesId !== null && tx.get('SELECT 1 AS found FROM profiles WHERE user_id = ? AND species_id = ?', userId, cosmetic.speciesId) === null) throw new EconomyError('species_locked')
    } else if (item.kind !== 'rebirth') {
      throw new EconomyError('unavailable')
    }

    const price = item.kind === 'rebirth'
      ? rebirthPriceFor(tx.get<{ n: number }>('SELECT rebirth_count AS n FROM profiles WHERE user_id = ?', userId)?.n ?? 0)
      : item.price
    const ledgerId = debit(tx, userId, price, 'purchase', { type: 'shop', id: shopItemId }, now)
    tx.run('INSERT INTO purchases (id, user_id, shop_item_id, price_paid, ledger_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', newId(now), userId, shopItemId, price, ledgerId, now)
    if (item.stock !== null) tx.run('UPDATE shop_items SET stock = stock - 1 WHERE id = ?', shopItemId)
    if (item.kind === 'rebirth') rebirthBird(tx, userId, now)
    else grantCosmetic(tx, userId, item.cosmeticId ?? '', 'shop', now)
    return item.kind
  })
}