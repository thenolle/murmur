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

describe('filter routes', () => {
  test('only the admin edits rules', async () => {
    const { app, db, session } = await ready()
    const me = "(SELECT user_id FROM profiles WHERE handle = 'nolly')"
    const rule = { kind: 'word', pattern: 'badword', action: 'flag', severity: '5', scope: 'all' }

    db.run(`UPDATE users SET role = 'moderator' WHERE id = ${me}`)
    expect((await post(app, session, '/mod/filter/add', rule)).headers.get('location')).toContain('error=forbidden')

    db.run(`UPDATE users SET role = 'admin' WHERE id = ${me}`)
    expect((await post(app, session, '/mod/filter/add', rule)).headers.get('location')).toBe('/mod/filters')
    const id = db.get<{ id: string }>('SELECT id FROM filter_rules')?.id ?? ''
    await post(app, session, '/mod/filter/toggle', { id, enabled: '0' })
    expect(db.get<{ enabled: number }>('SELECT enabled FROM filter_rules')?.enabled).toBe(0)
    await post(app, session, '/mod/filter/delete', { id })
    expect(db.get('SELECT 1 AS found FROM filter_rules')).toBeNull()
  })

  test('the admin can unblock an image', async () => {
    const { app, db, session } = await ready()
    db.run("UPDATE users SET role = 'admin' WHERE id = (SELECT user_id FROM profiles WHERE handle = 'nolly')")
    db.run("INSERT INTO media_blocklist (phash, reason, created_at) VALUES ('f0f0f0f0f0f0f0f0', 'test', 1)")
    expect((await post(app, session, '/mod/blocklist/remove', { phash: 'f0f0f0f0f0f0f0f0' })).headers.get('location')).toBe('/mod/filters')
    expect(db.get('SELECT 1 AS found FROM media_blocklist')).toBeNull()
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    expect((await app.fetch(new Request(`${origin}/mod/filters`))).status).toBe(404)
  })
})