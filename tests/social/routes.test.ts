import { describe, expect, test } from 'bun:test'
import { privacyKeys, privacySettings } from '../../src/social/privacy.ts'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'
import { hatchedUser } from '../helpers/db.ts'

type Session = { cookie: string; csrf: string }

async function ready() {
  const test = createTestApp()
  const session = await signIn(test.app, test.state)
  await hatch(test.app, session)
  return { ...test, session }
}

type App = Awaited<ReturnType<typeof ready>>['app']

const post = (app: App, session: Session, path: string, fields: Record<string, string>) =>
  app.fetch(
    new Request(`${origin}${path}`, {
      method: 'POST',
      headers: { cookie: session.cookie, origin },
      body: new URLSearchParams({ csrf: session.csrf, ...fields })
    })
  )

describe('settings routes', () => {
  test('saves the profile and reports invalid input', async () => {
    const { app, db, session } = await ready()
    const ok = await post(app, session, '/settings/profile', { displayName: 'Pip II', bio: 'hello', visibility: 'flock' })
    expect(ok.status).toBe(303)
    expect(ok.headers.get('location')).toBe('/settings')
    expect(db.get<{ display_name: string; visibility: string }>('SELECT display_name, visibility FROM profiles')).toEqual({ display_name: 'Pip II', visibility: 'flock' })

    const bad = await post(app, session, '/settings/profile', { displayName: '   ', bio: '', visibility: 'public' })
    expect(bad.headers.get('location')).toContain('error=name_invalid')
  })

  test('saves privacy settings and rejects unknown fields', async () => {
    const { app, db, session } = await ready()
    const defaults = Object.fromEntries(privacyKeys.map((key) => [key, privacySettings[key].fallback]))
    const ok = await post(app, session, '/settings/privacy', { ...defaults, 'dm.who': 'nobody' })
    expect(ok.status).toBe(303)
    expect(db.get<{ value: string }>("SELECT value FROM privacy_settings WHERE key = 'dm.who'")?.value).toBe('nobody')
    expect((await post(app, session, '/settings/privacy', { ...defaults, surprise: 'x' })).status).toBe(400)
  })

  test('exports data as a download without secrets', async () => {
    const { app, session } = await ready()
    const response = await app.fetch(new Request(`${origin}/settings/export`, { headers: { cookie: session.cookie } }))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain('attachment')
    const text = await response.text()
    expect((JSON.parse(text) as { data: { profile: { handle: string }[] } }).data.profile[0]?.handle).toBe('nolly')
    expect(text).not.toContain('google_sub_hash')
    expect((await app.fetch(new Request(`${origin}/settings/export`))).status).toBe(401)
  })

  test('refuses to delete the admin or a wrong confirmation', async () => {
    const { app, session } = await ready()
    const wrong = await post(app, session, '/settings/delete', { confirm: 'someone-else' })
    expect(wrong.headers.get('location')).toContain('error=handle_mismatch')
    const admin = await post(app, session, '/settings/delete', { confirm: 'nolly' })
    expect(admin.headers.get('location')).toContain('error=is_admin')
  })
})

describe('social routes', () => {
  test('follow, unfollow and block', async () => {
    const { app, db, session } = await ready()
    hatchedUser(db, 'sparrow')
    const status = () => db.get<{ status: string }>("SELECT status FROM follows WHERE follower_id = (SELECT user_id FROM profiles WHERE handle = 'nolly')")?.status ?? null

    const follow = await post(app, session, '/social/follow', { handle: 'sparrow' })
    expect(follow.headers.get('location')).toBe('/u/sparrow')
    expect(status()).toBe('accepted')

    await post(app, session, '/social/unfollow', { handle: 'sparrow' })
    expect(status()).toBeNull()

    await post(app, session, '/social/block', { handle: 'sparrow' })
    const blocked = await post(app, session, '/social/follow', { handle: 'sparrow' })
    expect(blocked.headers.get('location')).toContain('error=blocked')
  })

  test('flock profiles turn follows into requests', async () => {
    const { app, db, session } = await ready()
    const sparrow = hatchedUser(db, 'sparrow')
    db.run("UPDATE profiles SET visibility = 'flock' WHERE user_id = ?", sparrow)
    await post(app, session, '/social/follow', { handle: 'sparrow' })
    expect(db.get<{ status: string }>('SELECT status FROM follows WHERE followee_id = ?', sparrow)?.status).toBe('pending')
  })

  test('unknown handles and page paths behave', async () => {
    const { app, session } = await ready()
    const missing = await post(app, session, '/social/follow', { handle: 'ghost' })
    expect(missing.headers.get('location')).toContain('error=unknown_user')
    expect((await app.fetch(new Request(`${origin}/settings`))).status).toBe(404)
    expect((await app.fetch(new Request(`${origin}/u/nolly`))).status).toBe(404)
  })
})