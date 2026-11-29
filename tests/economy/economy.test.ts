import { describe, expect, test } from 'bun:test'
import { REBIRTH_PRICE, rebirthPriceFor } from '../../src/avatars/catalog.ts'
import { emptyManifest } from '../../src/art/scan.ts'
import { questCatalog, syncEconomy } from '../../src/economy/catalog.ts'
import { achievementStatus, claimQuest, questStatus, refreshAchievements } from '../../src/economy/progress.ts'
import { buy, shopList } from '../../src/economy/shop.ts'
import { EconomyError, claimDaily, credit, dailyStatus, debit, ledger, wallet } from '../../src/economy/wallet.ts'
import { MINIGAME_DAILY_CAP } from '../../src/minigames/service.ts'
import { createPost } from '../../src/posts/create.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const DAY = 86_400_000
const art = emptyManifest()

function world() {
  const db = seededDb()
  syncEconomy(db)
  return { db, a: hatchedUser(db, 'alpha'), b: hatchedUser(db, 'bravo') }
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof EconomyError ? error.code : 'other'
  }
  return undefined
}

const chirp = (body: string) => ({
  kind: 'chirp' as const, body, title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: []
})

describe('wallet', () => {
  test('credits and debits through the ledger, with idempotency', () => {
    const { db, a } = world()
    expect(credit(db, a, 100, 'test', null, 'k1', 1)).toBe(true)
    expect(credit(db, a, 100, 'test', null, 'k1', 2)).toBe(false)
    expect(wallet(db, a)).toEqual({ balance: 100, lifetime: 100 })
    expect(codeOf(() => debit(db, a, 150, 'buy', null, 3))).toBe('insufficient')
    expect(debit(db, a, 40, 'buy', null, 4)).not.toBeNull()
    expect(debit(db, a, 0, 'free', null, 5)).toBeNull()
    expect(wallet(db, a)).toEqual({ balance: 60, lifetime: 100 })
    expect(ledger(db, a).map((row) => row.delta)).toEqual([-40, 100])
    expect(() => credit(db, a, 0, 'bad', null, null)).toThrow(RangeError)
  })

  test('the daily claim pays once a day and rewards streaks', () => {
    const { db, a } = world()
    const start = Date.UTC(2026, 10, 1, 12)
    expect(dailyStatus(db, a, start)).toEqual({ claimed: false, days: 0, next: 50 })
    expect(claimDaily(db, a, start)).toBe(50)
    expect(codeOf(() => claimDaily(db, a, start + 1000))).toBe('already_claimed')
    expect(claimDaily(db, a, start + DAY)).toBe(60)
    expect(claimDaily(db, a, start + 2 * DAY)).toBe(70)
    expect(claimDaily(db, a, start + 5 * DAY)).toBe(50)
    for (let day = 6; day < 14; day++) claimDaily(db, a, start + day * DAY)
    expect(claimDaily(db, a, start + 14 * DAY)).toBe(110)
  })
})

describe('quests and achievements', () => {
  test('sync is idempotent and retires removed quests', () => {
    const { db } = world()
    db.run("INSERT INTO quests (id, kind, name_key, rule, reward, active) VALUES ('old', 'daily', 'quest.old', '{}', '{}', 1)")
    syncEconomy(db)
    syncEconomy(db)
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM quests WHERE active = 1')?.n).toBe(6)
    expect(db.get<{ active: number }>("SELECT active FROM quests WHERE id = 'old'")?.active).toBe(0)
  })

  test('progress comes from real activity and each period pays once', () => {
    const { db, a } = world()
    const now = Date.UTC(2026, 10, 4, 10)
    expect(codeOf(() => claimQuest(db, a, 'daily-post', now))).toBe('not_ready')
    createPost(db, a, chirp('hello'), now)
    expect(questStatus(db, a, now).find((quest) => quest.id === 'daily-post')).toMatchObject({ progress: 1, claimable: true })
    expect(claimQuest(db, a, 'daily-post', now)).toBe(30)
    expect(codeOf(() => claimQuest(db, a, 'daily-post', now))).toBe('already_claimed')
    expect(codeOf(() => claimQuest(db, a, 'nope', now))).toBe('unknown')
    expect(questStatus(db, a, now).find((quest) => quest.id === 'daily-post')).toMatchObject({ claimed: true, claimable: false })

    const tomorrow = now + DAY
    expect(questStatus(db, a, tomorrow).find((quest) => quest.id === 'daily-post')).toMatchObject({ progress: 0, claimed: false })
    expect(questStatus(db, a, tomorrow).find((quest) => quest.id === 'weekly-posts')?.progress).toBe(1)
    expect(wallet(db, a)?.balance).toBe(30)
  })

  test('achievements are earned once with a reward and a notification', () => {
    const { db, a } = world()
    const now = Date.UTC(2026, 10, 4, 10)
    expect(refreshAchievements(db, a, now)).toEqual([])
    createPost(db, a, chirp('first'), now)
    expect(refreshAchievements(db, a, now)).toEqual(['first-chirp'])
    expect(refreshAchievements(db, a, now)).toEqual([])
    expect(wallet(db, a)?.balance).toBe(50)
    expect(db.get("SELECT 1 AS found FROM notifications WHERE user_id = ? AND kind = 'achievement.earned'", a)).not.toBeNull()
    expect(achievementStatus(db, a).find((item) => item.id === 'first-chirp')).toMatchObject({ earned: true, progress: 1 })
  })
})

describe('shop', () => {
  test('buying checks funds, ownership and stock, and grants the item', () => {
    const { db, a, b } = world()
    expect(shopList(db, art, a).items.some((item) => item.id === 'shop-bg-slate')).toBe(true)
    expect(codeOf(() => buy(db, a, 'shop-bg-slate'))).toBe('insufficient')
    expect(codeOf(() => buy(db, a, 'nope'))).toBe('unknown')

    credit(db, a, 1000, 'test', null, null)
    credit(db, b, 1000, 'test', null, null)
    db.run("UPDATE shop_items SET stock = 1 WHERE id = 'shop-bg-slate'")
    expect(buy(db, a, 'shop-bg-slate')).toBe('cosmetic')
    expect(wallet(db, a)?.balance).toBe(600)
    expect(db.get("SELECT 1 AS found FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = 'bg-slate'", a)).not.toBeNull()
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM purchases WHERE user_id = ?', a)?.n).toBe(1)
    expect(codeOf(() => buy(db, a, 'shop-bg-slate'))).toBe('sold_out')
    expect(codeOf(() => buy(db, b, 'shop-bg-slate'))).toBe('sold_out')
    db.run("UPDATE shop_items SET stock = NULL WHERE id = 'shop-bg-slate'")
    expect(codeOf(() => buy(db, a, 'shop-bg-slate'))).toBe('owned')

    db.run("UPDATE shop_items SET available_until = 1 WHERE id = 'shop-bg-slate'")
    expect(codeOf(() => buy(db, b, 'shop-bg-slate'))).toBe('unavailable')
    expect(wallet(db, b)?.balance).toBe(1000)
  })

  test('rebirth charges and rebirths together or not at all', () => {
    const { db, a } = world()
    const before = db.get<{ index: number }>('SELECT bird_index AS "index" FROM profiles WHERE user_id = ?', a)?.index
    credit(db, a, REBIRTH_PRICE - 1, 'test', null, null)
    expect(codeOf(() => buy(db, a, 'shop-rebirth'))).toBe('insufficient')
    expect(db.get<{ n: number }>('SELECT rebirth_count AS n FROM profiles WHERE user_id = ?', a)?.n).toBe(0)

    credit(db, a, 1, 'test', null, null)
    expect(buy(db, a, 'shop-rebirth')).toBe('rebirth')
    expect(wallet(db, a)?.balance).toBe(0)
    expect(db.get<{ n: number; index: number }>('SELECT rebirth_count AS n, bird_index AS "index" FROM profiles WHERE user_id = ?', a)).toMatchObject({ n: 1 })
    expect(db.get<{ index: number }>('SELECT bird_index AS "index" FROM profiles WHERE user_id = ?', a)?.index).not.toBe(before)
  })
})

describe('rebirth pacing', () => {
  test('is hard but reachable, and later rebirths cost more up to a cap', () => {
    const { db, a } = world()
    const start = Date.UTC(2026, 10, 1)
    const amounts = Array.from({ length: 10 }, (_, day) => claimDaily(db, a, start + day * DAY))
    const dailyBest = amounts.at(-1) ?? 0
    const sum = (kind: string) => questCatalog.filter((quest) => quest.kind === kind).reduce((total, quest) => total + quest.reward, 0)
    const engaged = dailyBest + sum('daily') + sum('weekly') / 7 + MINIGAME_DAILY_CAP

    expect(REBIRTH_PRICE / engaged).toBeGreaterThan(25)
    expect(REBIRTH_PRICE / engaged).toBeLessThan(60)
    expect(REBIRTH_PRICE / dailyBest).toBeGreaterThan(60)
    expect(REBIRTH_PRICE / dailyBest).toBeLessThan(150)

    expect(rebirthPriceFor(0)).toBe(REBIRTH_PRICE)
    expect([0, 1, 2, 3, 4, 5].map(rebirthPriceFor)).toEqual([10_000, 15_000, 20_000, 25_000, 30_000, 35_000])
    expect(rebirthPriceFor(100)).toBe(REBIRTH_PRICE * 5)
    expect(rebirthPriceFor(100) / engaged).toBeLessThan(200)
  })

  test('the price rises after each rebirth and is charged exactly', () => {
    const { db, a } = world()
    credit(db, a, REBIRTH_PRICE, 'test', null, null)
    buy(db, a, 'shop-rebirth')
    expect(shopList(db, art, a).rebirth).toEqual({ price: 15_000, count: 1 })
    credit(db, a, 14_999, 'test', null, null)
    expect(codeOf(() => buy(db, a, 'shop-rebirth'))).toBe('insufficient')
    credit(db, a, 1, 'test', null, null)
    buy(db, a, 'shop-rebirth')
    expect(db.get<{ paid: number }>("SELECT price_paid AS paid FROM purchases WHERE shop_item_id = 'shop-rebirth' ORDER BY id DESC LIMIT 1")?.paid).toBe(15_000)
    expect(wallet(db, a)?.balance).toBe(0)
  })
})