import { describe, expect, test } from 'bun:test'
import { connect, connectedUsers, isConnected, publish, roomFor } from '../../src/realtime/hub.ts'
import { announceMessage, pollCounts } from '../../src/realtime/live.ts'
import { openStream } from '../../src/realtime/stream.ts'
import { startDm } from '../../src/messages/service.ts'
import { createTestApp, origin, signIn } from '../helpers/app.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

async function readUntil(reader: ReadableStreamDefaultReader<Uint8Array>, needle: string): Promise<string> {
  let text = ''
  for (let turn = 0; turn < 20 && !text.includes(needle); turn++) text += new TextDecoder().decode((await reader.read()).value)
  return text
}

describe('hub', () => {
  test('delivers to connected birds, limits tabs and cleans up', () => {
    const got: string[] = []
    const offs = [connect('hub-user', (event, data) => got.push(`${event}:${JSON.stringify(data)}`))]
    publish(['hub-user', 'nobody'], 'ping', { n: 1 })
    expect(got).toEqual(['ping:{"n":1}'])
    for (let index = 0; index < 4; index++) offs.push(connect('hub-user', () => {}))
    expect(roomFor('hub-user')).toBe(false)
    expect(connect('hub-user', () => {})).toBeNull()
    for (const off of offs) off?.()
    expect(isConnected('hub-user')).toBe(false)
    expect(connectedUsers()).not.toContain('hub-user')
  })
})

describe('stream', () => {
  test('sends the first counts, live events and heartbeats, and closes on abort', async () => {
    const abort = new AbortController()
    const response = openStream('stream-user', abort.signal, [['unread', { notifications: 2, messages: 0 }]], 30)
    if (!response?.body) throw new Error('expected a stream')
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const reader = response.body.getReader()
    expect(await readUntil(reader, 'event: unread')).toContain('retry: 3000')
    publish(['stream-user'], 'message', { id: 'm1' })
    expect(await readUntil(reader, 'event: message')).toContain('"id":"m1"')
    expect(await readUntil(reader, ': ping')).toContain(': ping')
    abort.abort()
    expect((await reader.read()).done).toBe(true)
    expect(isConnected('stream-user')).toBe(false)
  })
})

describe('live counts', () => {
  test('publish only when the numbers change, and only to connected birds', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const got: unknown[] = []
    const off = connect(a, (_event, data) => got.push(data))
    expect(pollCounts(db)).toBe(1)
    expect(pollCounts(db)).toBe(0)
    db.run("INSERT INTO notifications (id, user_id, kind, created_at) VALUES ('N1', ?, 'x', 1)", a)
    expect(pollCounts(db)).toBe(1)
    expect(got).toEqual([{ notifications: 0, messages: 0 }, { notifications: 1, messages: 0 }])
    off?.()
    expect(pollCounts(db)).toBe(0)
  })

  test('new messages reach the other members but never the sender', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const b = hatchedUser(db, 'bravo')
    const chat = startDm(db, a, 'bravo')
    const toA: string[] = []
    const toB: string[] = []
    const offs = [connect(a, (event) => toA.push(event)), connect(b, (event) => toB.push(event))]
    announceMessage(db, chat, 'M1', a)
    expect([toA, toB]).toEqual([[], ['message']])
    for (const off of offs) off?.()
  })
})

describe('stream route', () => {
  test('needs a session and then opens an event stream', async () => {
    const { app, state } = createTestApp()
    expect((await app.fetch(new Request(`${origin}/api/stream`))).status).toBe(401)
    const session = await signIn(app, state)
    const response = await app.fetch(new Request(`${origin}/api/stream`, { headers: { cookie: session.cookie } }))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'")
    const reader = response.body?.getReader()
    if (!reader) throw new Error('expected a stream')
    expect(await readUntil(reader, 'event: unread')).toContain('"notifications":0')
    await reader.cancel()
  })
})