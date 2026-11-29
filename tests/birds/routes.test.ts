import { describe, expect, test } from 'bun:test'
import { createTestApp, origin, signIn } from '../helpers/app.ts'

async function firstSpecies(app: ReturnType<typeof createTestApp>['app']): Promise<string> {
  const response = await app.fetch(new Request(`${origin}/api/species`))
  const body = (await response.json()) as { species: { id: string }[] }
  return body.species[0]?.id ?? ''
}

const welcome = (app: ReturnType<typeof createTestApp>['app'], session: { cookie: string; csrf: string }, fields: Record<string, string>) =>
  app.fetch(
    new Request(`${origin}/welcome/hatch`, {
      method: 'POST',
      headers: { cookie: session.cookie, origin },
      body: new URLSearchParams({ csrf: session.csrf, ...fields })
    })
  )

describe('bird routes', () => {
  test('lists species and rejects unknown locales', async () => {
    const { app } = createTestApp()
    const response = await app.fetch(new Request(`${origin}/api/species`))
    const body = (await response.json()) as { species: unknown[] }
    expect(body.species.length).toBeGreaterThan(100)
    expect((await app.fetch(new Request(`${origin}/api/species?locale=xx-nope`))).status).toBe(400)
  })

  test('serves species detail and 404s unknown ids', async () => {
    const { app } = createTestApp()
    const id = await firstSpecies(app)
    const detail = (await (await app.fetch(new Request(`${origin}/api/species/${id}`))).json()) as { regions: unknown[]; habitats: unknown[] }
    expect(detail.regions.length).toBeGreaterThan(0)
    expect((await app.fetch(new Request(`${origin}/api/species/nope`))).status).toBe(404)
  })

  test('name proposals need sign-in and change with the round', async () => {
    const { app, state } = createTestApp()
    const id = await firstSpecies(app)
    expect((await app.fetch(new Request(`${origin}/api/names?species=${id}`))).status).toBe(401)
    const { cookie } = await signIn(app, state)
    const get = async (round: number) =>
      ((await (await app.fetch(new Request(`${origin}/api/names?species=${id}&round=${round}`, { headers: { cookie } }))).json()) as { names: string[] }).names
    const [r0, r1] = [await get(0), await get(1)]
    expect(r0).toHaveLength(6)
    expect(r1).not.toEqual(r0)
  })

  test('hatching through the form creates the bird once', async () => {
    const { app, db, state } = createTestApp()
    const id = await firstSpecies(app)
    const session = await signIn(app, state)

    const reserved = await welcome(app, session, { species: id, pick: 'Pip', custom: '', handle: 'admin' })
    expect(reserved.status).toBe(303)
    expect(reserved.headers.get('location')).toContain('error=handle_reserved')

    const ok = await welcome(app, session, { species: id, pick: 'Pip', custom: '', handle: 'nolly' })
    expect(ok.status).toBe(303)
    expect(ok.headers.get('location')).toBe('/')
    expect(db.get<{ handle: string }>('SELECT handle FROM profiles')?.handle).toBe('nolly')

    const again = await welcome(app, session, { species: id, pick: 'Pip', custom: '', handle: 'other' })
    expect(again.headers.get('location')).toContain('error=already_hatched')
  })

  test('species changes once through the API', async () => {
    const { app, state } = createTestApp()
    const list = (await (await app.fetch(new Request(`${origin}/api/species`))).json()) as { species: { id: string }[] }
    const [first = '', second = ''] = list.species.map((s) => s.id)
    const session = await signIn(app, state)
    await welcome(app, session, { species: first, pick: 'Pip', custom: '', handle: 'nolly' })

    const change = () =>
      app.fetch(
        new Request(`${origin}/api/me/species`, {
          method: 'POST',
          headers: { cookie: session.cookie, origin, 'x-csrf-token': session.csrf, 'content-type': 'application/json' },
          body: JSON.stringify({ species: second })
        })
      )
    expect((await change()).status).toBe(200)
    expect((await change()).status).toBe(409)
  })

  test('does not shadow the welcome page with an API route', async () => {
    const { app } = createTestApp()
    expect((await app.fetch(new Request(`${origin}/welcome`))).status).toBe(404)
    expect((await app.fetch(new Request(`${origin}/welcome/hatch`))).status).toBe(405)
  })
})