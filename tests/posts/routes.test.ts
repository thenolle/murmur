import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

type Session = { cookie: string; csrf: string }

async function ready() {
  const test = createTestApp()
  const session = await signIn(test.app, test.state)
  await hatch(test.app, session)
  return { ...test, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']

const post = (app: App, session: Session, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('post routes', () => {
  test('creates a chirp, perches it and reports errors', async () => {
    const { app, db, session } = await ready()
    const created = await post(app, session, '/posts/create', { kind: 'chirp', body: 'hello #nest', visibility: 'public', back: '/' })
    expect(created.status).toBe(303)
    expect(created.headers.get('location')).toBe('/')
    const id = db.get<{ id: string }>('SELECT id FROM posts')?.id ?? ''

    await post(app, session, '/posts/perch', { id, back: '/' })
    expect(db.get<{ n: number }>('SELECT perch_count AS n FROM posts WHERE id = ?', id)?.n).toBe(1)

    const empty = await post(app, session, '/posts/create', { kind: 'chirp', body: '', visibility: 'public', back: '/' })
    expect(empty.headers.get('location')).toContain('error=empty')
  })

  test('saves and unsaves a post', async () => {
    const { app, db, session } = await ready()
    await post(app, session, '/posts/create', { kind: 'chirp', body: 'keep me', visibility: 'public', back: '/' })
    const id = db.get<{ id: string }>('SELECT id FROM posts')?.id ?? ''
    await post(app, session, '/posts/bookmark', { id, back: '/' })
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM bookmarks')?.n).toBe(1)
    await post(app, session, '/posts/unbookmark', { id, back: '/' })
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM bookmarks')?.n).toBe(0)
  })

  test('creates and votes in a poll, then writes an article', async () => {
    const { app, db, session } = await ready()
    const created = await post(app, session, '/posts/create', { kind: 'poll', body: 'Best?', visibility: 'public', options: 'Yes\nNo', minutes: '60' })
    const id = created.headers.get('location')?.replace('/p/', '') ?? ''
    const option = db.get<{ id: string }>('SELECT id FROM poll_options WHERE post_id = ? ORDER BY position', id)?.id ?? ''
    await post(app, session, '/posts/vote', { id, opt0: option })
    expect(db.get<{ n: number }>('SELECT vote_count AS n FROM poll_options WHERE id = ?', option)?.n).toBe(1)

    const article = await post(app, session, '/posts/article', { title: 'Hello', body: 'World', visibility: 'public' })
    expect(article.headers.get('location')).toMatch(/^\/p\//)
  })

  test('page paths are not shadowed and anonymous writes are refused', async () => {
    const { app } = await ready()
    expect((await app.fetch(new Request(`${origin}/write`))).status).toBe(404)
    expect((await app.fetch(new Request(`${origin}/p/anything`))).status).toBe(404)
    expect((await app.fetch(new Request(`${origin}/posts/perch`, { method: 'POST', headers: { origin }, body: new URLSearchParams({ csrf: 'x', id: 'y' }) }))).status).toBe(401)
  })
})