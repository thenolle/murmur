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

const nest = { name: 'Garden birds', slug: 'garden-birds', description: '', visibility: 'public', region: 'palearctic' }

describe('nest and region routes', () => {
  test('creates a nest, posts into it and reports errors', async () => {
    const { app, db, session } = await ready()
    const created = await post(app, session, '/nests/create', nest)
    expect(created.headers.get('location')).toBe('/n/garden-birds')

    const id = db.get<{ id: string }>('SELECT id FROM nests')?.id ?? ''
    await post(app, session, '/posts/create', { kind: 'chirp', body: 'first nest post', visibility: 'nest', nest: id, back: '/n/garden-birds' })
    expect(db.get<{ nestId: string }>('SELECT nest_id AS nestId FROM posts')?.nestId).toBe(id)

    expect((await post(app, session, '/nests/create', { ...nest, slug: 'x' })).headers.get('location')).toContain('error=slug_invalid')
    expect((await post(app, session, '/nests/create', nest)).headers.get('location')).toContain('error=slug_taken')
    expect((await post(app, session, '/nests/join', { slug: 'garden-birds' })).headers.get('location')).toContain('error=already_member')
    expect((await post(app, session, '/nests/transfer', { slug: 'garden-birds', handle: 'ghost' })).headers.get('location')).toContain('error=unknown_user')
  })

  test('joins a regional chat and keeps page paths free', async () => {
    const { app, session } = await ready()
    const joined = await post(app, session, '/regions/chat/join', { slug: 'palearctic' })
    expect(joined.headers.get('location')).toMatch(/^\/messages\//)
    expect((await post(app, session, '/regions/chat/join', { slug: 'atlantis' })).headers.get('location')).toContain('error=not_found')
    for (const path of ['/nests', '/n/garden-birds', '/n/garden-birds/manage', '/regions', '/regions/palearctic']) {
      expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
    }
  })
})