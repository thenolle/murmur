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

describe('story routes', () => {
  test('creates a story, makes a highlight and reports errors', async () => {
    const { app, db, session } = await ready()
    const created = await post(app, session, '/stories/create', { text: 'hello world', background: 'meadow', audience: 'flock' })
    expect(created.headers.get('location')).toBe('/')
    const id = db.get<{ id: string }>('SELECT id FROM stories')?.id ?? ''

    const highlight = await post(app, session, '/stories/highlight', { title: 'First', s0: id })
    expect(highlight.headers.get('location')).toMatch(/^\/highlights\//)
    const bad = await post(app, session, '/stories/create', { text: ' ', background: 'meadow', audience: 'flock' })
    expect(bad.headers.get('location')).toContain('error=empty')
    await post(app, session, '/stories/delete', { id })
    expect(db.get('SELECT 1 AS found FROM stories')).toBeNull()
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/stories/new', '/stories/archive', '/stories/alpha', '/highlights/x']) {
      expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
    }
  })
})