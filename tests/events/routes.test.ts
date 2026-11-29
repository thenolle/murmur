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

const local = (at: number): string => new Date(at).toISOString().slice(0, 16)

describe('event routes', () => {
  test('creates, leaves, rejoins, refuses early check-in and cancels', async () => {
    const { app, db, session } = await ready()
    const start = Date.now() + 2 * 3_600_000
    const fields = { title: 'Dawn chorus walk', description: '', start: local(start), end: local(start + 3_600_000) }

    expect((await post(app, session, '/events/create', { ...fields, title: 'x' })).headers.get('location')).toContain('error=title_invalid')
    const created = await post(app, session, '/events/create', fields)
    const id = db.get<{ id: string }>('SELECT id FROM events')?.id ?? ''
    expect(created.headers.get('location')).toBe(`/events/${id}`)

    expect((await post(app, session, '/events/leave', { id })).headers.get('location')).toBe(`/events/${id}`)
    expect(db.get('SELECT 1 AS found FROM event_rsvps')).toBeNull()
    await post(app, session, '/events/rsvp', { id, status: 'going' })
    expect(db.get<{ status: string }>('SELECT status FROM event_rsvps')?.status).toBe('going')
    expect((await post(app, session, '/events/checkin', { id })).headers.get('location')).toContain('error=not_live')

    await post(app, session, '/events/cancel', { id })
    expect(db.get<{ status: string }>('SELECT status FROM events')?.status).toBe('cancelled')
    expect((await post(app, session, '/events/rsvp', { id, status: 'interested' })).headers.get('location')).toContain('error=closed')
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/events', '/events/anything']) expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
  })
})