import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ffmpegPath, ffprobePath } from '../../src/media/ffmpeg.ts'
import { createTestApp, hatch, origin, signIn } from '../helpers/app.ts'

const maybe = ffmpegPath() !== null && ffprobePath() !== null ? test : test.skip

async function ready() {
  const t = createTestApp()
  const session = await signIn(t.app, t.state)
  await hatch(t.app, session)
  return { ...t, session }
}

async function png(): Promise<File> {
  const out = join(mkdtempSync(join(tmpdir(), 'murmur-route-')), 'a.png')
  const proc = Bun.spawn(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=1', '-frames:v', '1', out], { stdout: 'ignore', stderr: 'ignore' })
  await proc.exited
  return new File([await Bun.file(out).bytes()], 'a.png')
}

describe('media routes', () => {
  test('uploads need a valid csrf token and a sign-in', async () => {
    const { app, session } = await ready()
    const form = new FormData()
    form.set('file', new File(['x'], 'a.png'))
    const bad = await app.fetch(new Request(`${origin}/media/upload?csrf=wrong`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: form }))
    expect(bad.status).toBe(403)
    const anonymous = await app.fetch(new Request(`${origin}/media/upload`, { method: 'POST', headers: { origin }, body: form }))
    expect(anonymous.status).toBe(401)
  })

  test('unknown or malformed media ids are 404', async () => {
    const { app } = await ready()
    expect((await app.fetch(new Request(`${origin}/media/nope/full`))).status).toBe(404)
    expect((await app.fetch(new Request(`${origin}/media/${'A'.repeat(26)}/full`))).status).toBe(404)
  })

  maybe('uploads, serves with ranges, and hides unattached files from others', async () => {
    const { app, db, media, session } = await ready()
    const form = new FormData()
    form.set('file', await png())
    form.set('alt', 'test card')
    const response = await app.fetch(new Request(`${origin}/media/upload?csrf=${encodeURIComponent(session.csrf)}`, { method: 'POST', headers: { cookie: session.cookie, origin }, body: form }))
    expect(response.status).toBe(303)
    await media.idle()
    const id = db.get<{ id: string }>('SELECT id FROM media')?.id ?? ''

    const thumb = await app.fetch(new Request(`${origin}/media/${id}/thumb`, { headers: { cookie: session.cookie } }))
    expect(thumb.status).toBe(200)
    expect(thumb.headers.get('content-type')).toBe('image/webp')
    const range = await app.fetch(new Request(`${origin}/media/${id}/full`, { headers: { cookie: session.cookie, range: 'bytes=0-9' } }))
    expect(range.status).toBe(206)
    expect((await range.arrayBuffer()).byteLength).toBe(10)
    expect((await app.fetch(new Request(`${origin}/media/${id}/thumb`))).status).toBe(404)
  })
})