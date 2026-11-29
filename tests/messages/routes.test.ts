import { describe, expect, test } from 'bun:test'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'
import { hatchedUser } from '../helpers/db.ts'
import { setPrivacy } from '../../src/social/privacy.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  return { ...t, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']
const post = (app: App, session: { cookie: string; csrf: string }, path: string, fields: Record<string, string>) =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: new URLSearchParams({ csrf: session.csrf, ...fields }) }))

describe('message routes', () => {
  test('starts a chat, sends, reacts and reports errors', async () => {
    const { app, db, session } = await ready()
    const other = hatchedUser(db, 'sparrow')
    setPrivacy(db, other, { 'dm.who': 'everyone' })
    const started = await post(app, session, '/messages/start', { handle: 'sparrow' })
    const location = started.headers.get('location') ?? ''
    expect(location).toMatch(/^\/messages\//)
    const id = location.replace('/messages/', '')

    await post(app, session, '/messages/send', { id, body: 'hello there' })
    const message = db.get<{ id: string }>('SELECT id FROM messages')?.id ?? ''
    await post(app, session, '/messages/react', { id: message, conversation: id, reaction: 'heart' })
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM message_reactions')?.n).toBe(1)

    const empty = await post(app, session, '/messages/send', { id, body: ' ' })
    expect(empty.headers.get('location')).toContain('error=empty')
    const unknown = await post(app, session, '/messages/start', { handle: 'ghost' })
    expect(unknown.headers.get('location')).toContain('error=unknown_user')
  })

  test('creates a group and keeps page paths free', async () => {
    const { app, db, session } = await ready()
    setPrivacy(db, hatchedUser(db, 'sparrow'), { 'dm.who': 'everyone' })
    const created = await post(app, session, '/messages/group', { title: 'Birds', handles: 'sparrow' })
    expect(created.headers.get('location')).toMatch(/^\/messages\//)
    expect((await app.fetch(new Request(`${origin}/messages`))).status).toBe(404)
  })
})