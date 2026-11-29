import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  db_role(t.db)
  return { ...t, session }
}

function db_role(db: ReturnType<typeof createTestApp>['db']): void {
  db.run("UPDATE users SET role = 'moderator' WHERE id = (SELECT user_id FROM profiles LIMIT 1)")
}

type App = Awaited<ReturnType<typeof ready>>['app']
const post = (app: App, session: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('species routes', () => {
  test('suggests, rejects votes on your own, and lets staff accept', async () => {
    const { app, db, session } = await ready()
    const species = db.get<{ id: string }>("SELECT id FROM species WHERE status = 'active' ORDER BY id LIMIT 1")?.id ?? ''

    const proposed = await post(app, session, '/species/propose', { species, kind: 'name', name: 'Zephyrine' })
    expect(proposed.headers.get('location')).toBe(`/species/${species}`)
    const id = db.get<{ id: string }>('SELECT id FROM species_proposals')?.id ?? ''

    expect((await post(app, session, '/proposals/vote', { id, value: '1' })).headers.get('location')).toContain('error=own_proposal')
    expect((await post(app, session, '/species/propose', { species, kind: 'name', name: 'Zephyrine' })).headers.get('location')).toContain('error=duplicate')

    await post(app, session, '/proposals/resolve', { id, decision: 'accept', note: 'welcome' })
    expect(db.get('SELECT 1 AS found FROM bird_names WHERE species_id = ? AND name = ?', species, 'Zephyrine')).not.toBeNull()
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/species', '/species/anything', '/proposals']) {
      expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
    }
  })
})