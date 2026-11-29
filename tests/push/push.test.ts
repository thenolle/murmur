import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '@gambrel/core'
import { allowedEndpoint, latestNotice, pushDue, subscribe, unsubscribe } from '../../src/push/service.ts'
import { registerPushRoutes } from '../../src/push/routes.ts'
import { generateVapidKeys, vapidHeader } from '../../src/push/vapid.ts'
import { connect } from '../../src/realtime/hub.ts'
import { AppError } from '../../src/runtime/errors.ts'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const FCM = 'https://fcm.googleapis.com/fcm/send/abc'
const subject = 'mailto:test@example.com'
const keys = (userKeys = { p256dh: 'p', auth: 'a' }) => userKeys

describe('endpoints', () => {
  test('only known push services over https are accepted', () => {
    expect(allowedEndpoint(FCM)).toBe(true)
    expect(allowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(allowedEndpoint('https://web.push.apple.com/x')).toBe(true)
    expect(allowedEndpoint('https://abc.notify.windows.com/x')).toBe(true)
    expect(allowedEndpoint('http://fcm.googleapis.com/x')).toBe(false)
    expect(allowedEndpoint('https://fcm.googleapis.com.evil.com/x')).toBe(false)
    expect(allowedEndpoint('https://localhost:8080/x')).toBe(false)
    expect(allowedEndpoint('https://169.254.169.254/latest')).toBe(false)
    expect(allowedEndpoint('nonsense')).toBe(false)
  })

  test('subscriptions are limited per bird, move with the browser and can be removed', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const b = hatchedUser(db, 'bravo')
    expect(() => subscribe(db, a, { endpoint: 'https://evil.example/x', ...keys() })).toThrow(AppError)
    for (let index = 0; index < 5; index++) subscribe(db, a, { endpoint: `${FCM}${index}`, ...keys() })
    expect(() => subscribe(db, a, { endpoint: `${FCM}9`, ...keys() })).toThrow(AppError)
    subscribe(db, a, { endpoint: `${FCM}0`, ...keys() })
    subscribe(db, b, { endpoint: `${FCM}0`, ...keys() })
    expect(db.get<{ userId: string }>('SELECT user_id AS userId FROM push_subscriptions WHERE endpoint = ?', `${FCM}0`)?.userId).toBe(b)
    unsubscribe(db, a, `${FCM}1`)
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?', a)?.n).toBe(3)
  })
})

describe('vapid', () => {
  test('signs a verifiable token for the push service origin', async () => {
    const pair = await generateVapidKeys()
    const header = await vapidHeader(FCM, { ...pair, subject }, 1_000_000)
    const [, token = '', key = ''] = /^vapid t=(.+), k=(.+)$/.exec(header) ?? []
    expect(key).toBe(pair.publicKey)
    const [head = '', body = '', signature = ''] = token.split('.')
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1000 + 43_200, sub: subject })
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' })
    const point = Buffer.from(pair.publicKey, 'base64url')
    const verifier = await crypto.subtle.importKey(
      'jwk', { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33, 65).toString('base64url') },
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']
    )
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, Buffer.from(signature, 'base64url'), new TextEncoder().encode(`${head}.${body}`))).toBe(true)
  })
})

describe('sending', () => {
  test('wakes only birds with unread news, skips connected ones, and prunes dead devices', async () => {
    const db = seededDb()
    const [a, b, c, d] = ['alpha', 'bravo', 'charlie', 'delta'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string]
    const pair = await generateVapidKeys()
    const vapid = { ...pair, subject }
    for (const [user, endpoint] of [[a, `${FCM}ok`], [b, `${FCM}gone`], [c, `${FCM}busy`], [d, `${FCM}read`]] as const) subscribe(db, user, { endpoint, ...keys() })
    for (const user of [a, b, c]) db.run("INSERT INTO notifications (id, user_id, kind, created_at) VALUES (?, ?, 'x', 5000)", `N${user}`, user)
    db.run("INSERT INTO notifications (id, user_id, kind, created_at, read_at) VALUES ('Nd', ?, 'x', 5000, 6000)", d)

    const calls: string[] = []
    const send = (async (url: string) => {
      calls.push(url)
      return new Response(null, { status: url.includes('gone') ? 410 : 201 })
    }) as unknown as typeof fetch
    const off = connect(c, () => {})
    expect(await pushDue(db, vapid, 1000, 9000, send)).toBe(1)
    off?.()
    expect(calls.sort()).toEqual([`${FCM}gone`, `${FCM}ok`])
    expect(db.get<{ at: number }>('SELECT last_success_at AS at FROM push_subscriptions WHERE endpoint = ?', `${FCM}ok`)?.at).toBe(9000)
    expect(db.get('SELECT 1 AS found FROM push_subscriptions WHERE endpoint = ?', `${FCM}gone`)).toBeNull()
    expect(await pushDue(db, vapid, 6000, 9000, send)).toBe(0)
  })

  test('devices that keep failing are dropped after five tries', async () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const vapid = { ...(await generateVapidKeys()), subject }
    subscribe(db, a, { endpoint: `${FCM}flaky`, ...keys() })
    db.run("INSERT INTO notifications (id, user_id, kind, created_at) VALUES ('N1', ?, 'x', 5000)", a)
    const send = (async () => new Response(null, { status: 500 })) as unknown as typeof fetch
    for (let round = 0; round < 5; round++) await pushDue(db, vapid, 1000, 9000, send)
    expect(db.get('SELECT 1 AS found FROM push_subscriptions')).toBeNull()
  })

  test('the notice shows the newest unread item, or a generic line', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    expect(latestNotice(db, a)).toEqual({ title: 'Murmur', body: 'You have something new', url: '/notifications' })
    db.run("INSERT INTO notifications (id, user_id, kind, created_at) VALUES ('N1', ?, 'journey.arrived', 5000)", a)
    expect(latestNotice(db, a).body).toBe('Your migration journey has ended')
  })
})

describe('push routes', () => {
  test('serve the key and subscriptions to signed-in birds, and the worker with a root scope', async () => {
    const { app, db, state } = createTestApp()
    expect(((await (await app.fetch(new Request(`${origin}/api/push/key`))).json()) as { publicKey: string }).publicKey).toBe('test-public-key')
    const session = await signIn(app, state)
    await hatch(app, session)
    const call = (path: string, body: unknown) => app.fetch(new Request(`${origin}${path}`, {
      method: 'POST', headers: { cookie: session.cookie, origin, 'x-csrf-token': session.csrf, 'content-type': 'application/json' }, body: JSON.stringify(body)
    }))
    expect((await call('/api/push/subscribe', { endpoint: 'https://evil.example/x', p256dh: 'p', auth: 'a' })).status).toBe(400)
    expect((await call('/api/push/subscribe', { endpoint: FCM, p256dh: 'p', auth: 'a' })).status).toBe(200)
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM push_subscriptions')?.n).toBe(1)
    expect((await call('/api/push/unsubscribe', { endpoint: FCM })).status).toBe(200)
    expect(db.get('SELECT 1 AS found FROM push_subscriptions')).toBeNull()
    expect((await app.fetch(new Request(`${origin}/api/push/latest`, { headers: { cookie: session.cookie } }))).status).toBe(200)

    const dir = mkdtempSync(join(tmpdir(), 'murmur-sw-'))
    const plain = registerPushRoutes(createApp(), { db, vapid: null, clientDir: dir })
    expect((await plain.fetch(new Request(`${origin}/sw.js`))).status).toBe(404)
    expect((await plain.fetch(new Request(`${origin}/api/push/key`))).status).toBe(503)
    await Bun.write(join(dir, 'sw.js'), 'self.skipWaiting()')
    const worker = await plain.fetch(new Request(`${origin}/sw.js`))
    expect(worker.headers.get('service-worker-allowed')).toBe('/')
    expect(worker.headers.get('content-type')).toContain('javascript')
  })
})