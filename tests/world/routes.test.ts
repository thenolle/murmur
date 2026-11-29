import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  return { ...t, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']
const post = (app: App, session: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('world routes', () => {
  test('reports errors for impossible skips and unknown life list notes', async () => {
    const { app, session } = await ready()
    expect((await post(app, session, '/journey/skip', {})).headers.get('location')).toContain('error=not_found')
    expect((await post(app, session, '/life-list/note', { species: 'nope', note: 'hi' })).headers.get('location')).toContain('error=not_found')
    expect((await post(app, session, '/life-list/note', { species: 'nope', note: 'x'.repeat(201) })).headers.get('location')).toContain('error=bad_note')
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/journey', '/life-list']) expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
  })
})