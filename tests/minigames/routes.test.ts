import { describe, expect, test } from 'bun:test'
import { syncMinigames } from '../../src/minigames/games.ts'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  syncMinigames(t.db)
  return { ...t, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']
const api = (app: App, session: { cookie: string; csrf: string }, path: string, body: unknown, type = 'application/json') =>
  app.fetch(new Request(`${origin}${path}`, { method: 'POST', headers: { cookie: session.cookie, origin, 'x-csrf-token': session.csrf, 'content-type': type }, body: JSON.stringify(body) }))

describe('minigame api', () => {
  test('starts a run, answers 404 for unknown games and runs, and needs JSON', async () => {
    const { app, db, session } = await ready()
    const started = await api(app, session, '/api/minigames/start', { game: 'nest-memory' })
    expect(started.status).toBe(200)
    const body = (await started.json()) as { run: string; data: { sequence: number[] } }
    expect(body.data.sequence).toHaveLength(30)
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM minigame_runs')?.n).toBe(1)

    expect((await api(app, session, '/api/minigames/start', { game: 'nope' })).status).toBe(404)
    expect((await api(app, session, '/api/minigames/submit', { run: 'missing' })).status).toBe(404)
    expect((await api(app, session, '/api/minigames/start', { game: 'nest-memory' }, 'text/plain')).status).toBe(415)

    const empty = await api(app, session, '/api/minigames/submit', { run: body.run })
    expect(((await empty.json()) as { status: string }).status).toBe('rejected')
  })

  test('page paths are not shadowed', async () => {
    const { app } = await ready()
    for (const path of ['/minigames', '/minigames/nest-memory']) expect((await app.fetch(new Request(`${origin}${path}`))).status).toBe(404)
  })
})