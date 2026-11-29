import { describe, expect, test } from 'bun:test'
import { REBIRTH_PRICE, syncCatalog } from '../../src/avatars/catalog.ts'
import { bumpStat, evaluateUnlocks, grantByReason, grantCosmetic, raiseStat } from '../../src/avatars/unlocks.ts'
import { WardrobeError, equip, inventory, loadout, unequip } from '../../src/avatars/wardrobe.ts'
import { completeOnboarding } from '../../src/birds/profiles.ts'
import { manifestOf, testManifest } from '../helpers/art.ts'
import { seededDb, seedUser } from '../helpers/db.ts'

function hatched() {
  const db = seededDb()
  const [a = '', b = ''] = db.all<{ id: string }>('SELECT id FROM species ORDER BY id LIMIT 2').map((row) => row.id)
  const user = seedUser(db)
  completeOnboarding(db, user, { speciesId: a, name: 'Pip', handle: 'pip', locale: 'en' })
  return { db, user, a, b }
}

const owned = (db: ReturnType<typeof hatched>['db'], user: string): string[] =>
  db.all<{ cosmetic_id: string }>('SELECT cosmetic_id FROM user_cosmetics WHERE user_id = ?', user).map((row) => row.cosmetic_id)

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof WardrobeError ? error.code : 'other'
  }
  return undefined
}

describe('unlocks', () => {
  test('onboarding grants starters silently', () => {
    const { db, user } = hatched()
    const starters = testManifest().cosmetics.filter((item) => item.rule.type === 'starter').map((item) => item.id)
    expect(owned(db, user).sort()).toEqual([...starters].sort())
    expect(db.all('SELECT id FROM notifications WHERE user_id = ?', user)).toHaveLength(0)
  })

  test('stats unlock items once and notify', () => {
    const { db, user } = hatched()
    expect(bumpStat(db, user, 'posts', 1)).toEqual(['hat-flower'])
    expect(bumpStat(db, user, 'posts', 1)).toEqual([])
    expect(db.all('SELECT id FROM notifications WHERE user_id = ? AND kind = ?', user, 'cosmetic.unlocked')).toHaveLength(1)
    expect(() => bumpStat(db, user, 'posts', 0)).toThrow(RangeError)
  })

  test('raiseStat only moves up', () => {
    const { db, user } = hatched()
    expect(raiseStat(db, user, 'days_active', 3)).toContain('frame-ring')
    raiseStat(db, user, 'days_active', 1)
    expect(db.get<{ value: number }>("SELECT value FROM user_stats WHERE key = 'days_active'")?.value).toBe(3)
  })

  test('reason grants hand out the matching items', () => {
    const { db, user } = hatched()
    expect(grantByReason(db, user, 'event.first-migration')).toEqual(['hat-halo'])
    expect(grantByReason(db, user, 'event.first-migration')).toEqual([])
    expect(evaluateUnlocks(db, user)).toEqual([])
  })
})

describe('catalog sync', () => {
  test('is idempotent, registers shop items and the rebirth price', () => {
    const { db } = hatched()
    syncCatalog(db, testManifest())
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM cosmetics')?.n).toBe(testManifest().cosmetics.length)
    expect(db.get<{ price: number }>("SELECT price FROM shop_items WHERE id = 'shop-bg-slate'")?.price).toBe(400)
    expect(db.get<{ price: number }>("SELECT price FROM shop_items WHERE id = 'shop-rebirth'")?.price).toBe(REBIRTH_PRICE)
  })

  test('retires cosmetics whose art was removed, keeping ownership', () => {
    const { db, user } = hatched()
    const without = manifestOf(testManifest().cosmetics.filter((item) => item.id !== 'hat-cap'))
    expect(syncCatalog(db, without).retired).toBe(1)
    expect(db.get<{ status: string }>("SELECT status FROM cosmetics WHERE id = 'hat-cap'")?.status).toBe('retired')
    expect(owned(db, user)).toContain('hat-cap')
    expect(inventory(db, without, user).some((item) => item.id === 'hat-cap')).toBe(false)
  })
})

describe('wardrobe', () => {
  test('equips owned items, replaces within a slot, and unequips', () => {
    const { db, user } = hatched()
    expect(codeOf(() => equip(db, user, 'hat-crown'))).toBe('not_owned')
    expect(codeOf(() => equip(db, user, 'nope'))).toBe('unknown_cosmetic')
    equip(db, user, 'hat-cap')
    grantCosmetic(db, user, 'hat-flower', 'test')
    equip(db, user, 'hat-flower')
    expect(loadout(db, user).filter((entry) => entry.slot === 'hat')).toEqual([{ slot: 'hat', id: 'hat-flower' }])
    const items = inventory(db, testManifest(), user)
    expect(items.find((item) => item.id === 'hat-flower')?.equipped).toBe(true)
    expect(items.find((item) => item.id === 'hat-cap')?.equipped).toBe(false)
    unequip(db, user, 'hat')
    expect(loadout(db, user)).toHaveLength(0)
    expect(codeOf(() => unequip(db, user, 'nonsense'))).toBe('unknown_slot')
  })

  test('species-locked items stay with their species', () => {
    const { db, user, b } = hatched()
    db.run("INSERT INTO cosmetics (id, slot, rarity, name_key, data, species_id, created_at) VALUES ('locked', 'hat', 'rare', 'x', '{}', ?, 1)", b)
    grantCosmetic(db, user, 'locked', 'test')
    expect(codeOf(() => equip(db, user, 'locked'))).toBe('species_locked')
  })
})