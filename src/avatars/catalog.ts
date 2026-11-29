import type { ArtManifest } from '../art/scan.ts'
import type { Db } from '../db/database.ts'

export const REBIRTH_PRICE = 10_000

export const rebirthPriceFor = (rebirths: number): number =>
  Math.round(Math.min(REBIRTH_PRICE * (1 + 0.5 * rebirths), REBIRTH_PRICE * 5) / 100) * 100

export function syncCatalog(db: Db, art: ArtManifest, now: number = Date.now()): { cosmetics: number; retired: number } {
  return db.transaction((tx) => {
    const live = new Set(art.cosmetics.map((cosmetic) => cosmetic.id))
    for (const c of art.cosmetics) {
      const data = JSON.stringify({ name: c.name, src: c.src, anchor: c.anchor, scale: c.scale, dx: c.dx, dy: c.dy, behind: c.behind })
      tx.run(
        `INSERT INTO cosmetics (id, slot, rarity, name_key, data, species_id, unlock_rule, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)
         ON CONFLICT(id) DO UPDATE SET slot = excluded.slot, rarity = excluded.rarity, name_key = excluded.name_key,
           data = excluded.data, species_id = excluded.species_id, unlock_rule = excluded.unlock_rule, status = 'active'`,
        c.id, c.slot, c.rarity, `cosmetic.${c.id}`, data, c.speciesId, JSON.stringify(c.rule), now
      )
      if (c.price !== null) {
        tx.run(
          `INSERT INTO shop_items (id, kind, cosmetic_id, price, active, created_at) VALUES (?, 'cosmetic', ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET cosmetic_id = excluded.cosmetic_id, price = excluded.price, active = 1`,
          `shop-${c.id}`, c.id, c.price, now
        )
      } else {
        tx.run('UPDATE shop_items SET active = 0 WHERE id = ?', `shop-${c.id}`)
      }
    }

    let retired = 0
    for (const row of tx.all<{ id: string }>("SELECT id FROM cosmetics WHERE status = 'active'")) {
      if (live.has(row.id)) continue
      tx.run("UPDATE cosmetics SET status = 'retired' WHERE id = ?", row.id)
      tx.run('UPDATE shop_items SET active = 0 WHERE cosmetic_id = ?', row.id)
      retired++
    }

    tx.run(
      `INSERT INTO shop_items (id, kind, price, active, created_at) VALUES ('shop-rebirth', 'rebirth', ?, 1, ?)
       ON CONFLICT(id) DO UPDATE SET price = excluded.price, active = 1`,
      REBIRTH_PRICE, now
    )
    return { cosmetics: art.cosmetics.length, retired }
  })
}