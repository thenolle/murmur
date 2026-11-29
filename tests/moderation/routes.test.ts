import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'
import { hatchedUser } from '../helpers/db.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  const other = hatchedUser(t.db, 'bravo')
  return { ...t, session, other }
}

type App = Awaited<ReturnType<typeof ready>>['app']
const post = (app: App, session: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('moderation routes', () => {
  test('reports, staff-only decisions and the suspended guard', async () => {
    const { app, db, session, other } = await ready()
    const me = "(SELECT user_id FROM profiles WHERE handle = 'nolly')"
    db.run(`UPDATE users SET role = 'user' WHERE id = ${me}`)
    expect((await post(app, session, '/reports/create', { type: 'user', id: 'bravo', reason: 'spam' })).headers.get('location')).toBe('/report?sent=1')
    expect((await post(app, session, '/reports/create', { type: 'user', id: 'bravo', reason: 'spam' })).headers.get('location')).toContain('error=duplicate')
    expect((await post(app, session, '/reports/create', { type: 'user', id: 'bravo', reason: 'mean' })).headers.get('location')).toContain('error=bad_reason')

    const decision = { type: 'user', id: other, action: 'warn', amount: '', reason: 'Be kind' }
    expect((await post(app, session, '/mod/report', decision)).status).toBe(403)

    db.run(`UPDATE users SET role = 'moderator' WHERE id = ${me}`)
    expect((await post(app, session, '/mod/report', decision)).headers.get('location')).toBe('/mod')
    expect(db.get<{ n: number }>('SELECT COALESCE(SUM(points), 0) AS n FROM strikes WHERE user_id = ?', other)?.n).toBe(1)

    db.run("UPDATE users SET status = 'suspended' WHERE id = (SELECT user_id FROM profiles WHERE handle = 'nolly')")
    expect((await post(app, session, '/nests/create', { name: 'Club', slug: 'club', description: '', visibility: 'public', region: '' })).status).toBe(403)
    expect((await post(app, session, '/appeals/create', { action: 'missing', body: 'please' })).headers.get('location')).toContain('error=not_found')
    expect((await app.fetch(new Request(`${origin}/api/auth/session`, { headers: { cookie: session.cookie } }))).status).toBe(200)
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/report', '/appeals', '/mod', '/mod/u/anyone']) expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
  })
})