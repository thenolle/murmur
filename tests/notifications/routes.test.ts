import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'
import { hatchedUser } from '../helpers/db.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  return { ...t, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']
const post = (app: App, session: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('notification and list routes', () => {
  test('saves notification preferences and clears the inbox', async () => {
    const { app, db, session } = await ready()
    const saved = await post(app, session, '/settings/notifications', { follows: 'on', replies: 'off', mentions: 'on', reactions: 'on' })
    expect(saved.status).toBe(303)
    expect(db.get<{ value: string }>("SELECT value FROM preferences WHERE key = 'notify.replies'")?.value).toBe('off')
    db.run("INSERT INTO notifications (id, user_id, kind, created_at) SELECT 'N1', user_id, 'cosmetic.unlocked', 1 FROM profiles")
    await post(app, session, '/notifications/clear', {})
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications')?.n).toBe(0)
  })

  test('creates a list, adds a bird and reports errors', async () => {
    const { app, db, session } = await ready()
    hatchedUser(db, 'sparrow')
    const created = await post(app, session, '/lists/create', { name: 'Friends', description: '', visibility: 'private' })
    const target = created.headers.get('location') ?? ''
    expect(target).toMatch(/^\/lists\//)
    const id = target.replace('/lists/', '')
    await post(app, session, '/lists/add', { id, handle: 'sparrow' })
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM list_members')?.n).toBe(1)
    const bad = await post(app, session, '/lists/add', { id, handle: 'ghost' })
    expect(bad.headers.get('location')).toContain('error=unknown_user')
    const empty = await post(app, session, '/lists/create', { name: ' ', description: '', visibility: 'private' })
    expect(empty.headers.get('location')).toContain('error=name_invalid')
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    expect((await app.fetch(new Request(`${origin}/notifications`))).status).toBe(404)
    expect((await app.fetch(new Request(`${origin}/lists`))).status).toBe(404)
  })
})