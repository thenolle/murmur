import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

async function ready() {
  const { app, db, state } = createTestApp()
  const session = await signIn(app, state)
  await hatch(app, session)
  return { app, db, session }
}

const postJson = (app: Awaited<ReturnType<typeof ready>>['app'], session: { cookie: string; csrf: string }, path: string, body: unknown) =>
  app.fetch(
    new Request(`${origin}${path}`, {
      method: 'POST',
      headers: { cookie: session.cookie, origin, 'x-csrf-token': session.csrf, 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
  )

describe('avatar routes', () => {
  test('lists the inventory', async () => {
    const { app, session } = await ready()
    const inventory = (await (await app.fetch(new Request(`${origin}/api/me/inventory`, { headers: { cookie: session.cookie } }))).json()) as { items: unknown[] }
    expect(inventory.items.length).toBeGreaterThanOrEqual(5)
  })

  test('requires sign-in', async () => {
    const { app } = createTestApp()
    expect((await app.fetch(new Request(`${origin}/api/me/inventory`))).status).toBe(401)
  })

  test('equips through the API and refuses items you do not own', async () => {
    const { app, session } = await ready()
    expect((await postJson(app, session, '/api/me/equip', { cosmeticId: 'hat-cap' })).status).toBe(200)
    expect((await postJson(app, session, '/api/me/equip', { cosmeticId: 'hat-crown' })).status).toBe(403)
    expect((await postJson(app, session, '/api/me/unequip', { slot: 'hat' })).status).toBe(200)
  })

  test('equips through the form and redirects back', async () => {
    const { app, session } = await ready()
    const response = await app.fetch(
      new Request(`${origin}/wardrobe/equip`, {
        method: 'POST',
        headers: { cookie: session.cookie, origin },
        body: new URLSearchParams({ csrf: session.csrf, cosmeticId: 'hat-cap' })
      })
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('/wardrobe')
  })

  test('does not shadow the wardrobe page', async () => {
    const { app } = createTestApp()
    expect((await app.fetch(new Request(`${origin}/wardrobe`))).status).toBe(404)
  })
})