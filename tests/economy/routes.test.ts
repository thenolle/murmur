import { describe, expect, test } from 'bun:test'
import { syncEconomy } from '../../src/economy/catalog.ts'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  syncEconomy(t.db)
  return { ...t, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']
const post = (app: App, session: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('economy routes', () => {
  test('claims the daily feathers once and reports errors', async () => {
    const { app, db, session } = await ready()
    expect((await post(app, session, '/wallet/daily', {})).headers.get('location')).toBe('/wallet')
    expect(db.get<{ balance: number }>('SELECT balance FROM wallets')?.balance).toBe(50)
    expect((await post(app, session, '/wallet/daily', {})).headers.get('location')).toContain('error=already_claimed')
    expect((await post(app, session, '/quests/claim', { id: 'weekly-chat' })).headers.get('location')).toContain('error=not_ready')
    expect((await post(app, session, '/shop/buy', { item: 'nope' })).headers.get('location')).toContain('error=unknown')
    expect((await post(app, session, '/shop/buy', { item: 'shop-rebirth' })).headers.get('location')).toContain('error=insufficient')
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/wallet', '/shop']) expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
  })
})