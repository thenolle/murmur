import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ffmpegPath, ffprobePath } from '../../src/media/ffmpeg.ts'
import { canView } from '../../src/media/query.ts'
import { acceptUpload, createMediaWorker, deleteMedia, MediaError, purgeOrphans } from '../../src/media/service.ts'
import { sniff } from '../../src/media/sniff.ts'
import { fileResponse } from '../../src/media/store.ts'
import { createPost, deletePost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { PostError } from '../../src/posts/errors.ts'
import { createLogger } from '../../src/runtime/log.ts'
import { followUser } from '../../src/social/graph.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const hasFfmpeg = ffmpegPath() !== null && ffprobePath() !== null
const maybe = hasFfmpeg ? test : test.skip

const chirp = (extra: Partial<PostInput>): PostInput => ({
  kind: 'chirp', body: '', title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: [], ...extra
})

const bytesOf = (...values: number[]): Uint8Array<ArrayBuffer> => Uint8Array.from([...values, ...new Array<number>(16).fill(0)])

async function fixture(name: string, args: string[]): Promise<File> {
  const dir = mkdtempSync(join(tmpdir(), 'murmur-fixture-'))
  const out = join(dir, name)
  const proc = Bun.spawn(['ffmpeg', '-v', 'error', '-y', ...args, out], { stdout: 'ignore', stderr: 'ignore' })
  await proc.exited
  return new File([await Bun.file(out).bytes()], name)
}

const png = () => fixture('a.png', ['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=1', '-frames:v', '1'])

function readyMedia(db: ReturnType<typeof seededDb>, owner: string, kind: string): string {
  const id = `${Math.random().toString(36).slice(2).toUpperCase().padEnd(26, '0').slice(0, 26)}`
  db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, created_at) VALUES (?, ?, ?, 'ready', 'x/y', 1, 'h', 1)", id, owner, kind)
  return id
}

describe('sniff and ranges', () => {
  test('detects real types from magic bytes and rejects everything else', () => {
    expect(sniff(bytesOf(0xff, 0xd8, 0xff))?.mime).toBe('image/jpeg')
    expect(sniff(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))?.mime).toBe('image/png')
    expect(sniff(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))?.kind).toBe('video')
    expect(sniff(new TextEncoder().encode('<svg onload=alert(1)></svg>'))).toBeNull()
    expect(sniff(new Uint8Array(4))).toBeNull()
  })

  test('serves whole files and byte ranges', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'murmur-range-'))
    const path = join(dir, 'f.bin')
    await Bun.write(path, '0123456789')
    const file = Bun.file(path)
    expect(fileResponse(file, 'video/mp4', null).status).toBe(200)
    const part = fileResponse(file, 'video/mp4', 'bytes=2-4')
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(await part.text()).toBe('234')
    expect(await fileResponse(file, 'video/mp4', 'bytes=-3').text()).toBe('789')
    expect(await fileResponse(file, 'video/mp4', 'bytes=7-').text()).toBe('789')
    expect(fileResponse(file, 'video/mp4', 'bytes=50-60').status).toBe(416)
  })
})

describe('attaching media to posts', () => {
  test('maps media to post kinds and enforces ownership and single use', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const b = hatchedUser(db, 'bravo')
    const kindOf = (id: string) => db.get<{ kind: string }>('SELECT kind FROM posts WHERE id = ?', id)?.kind
    const codeOf = (fn: () => unknown) => {
      try { fn() } catch (error) { return error instanceof PostError ? error.code : 'other' }
      return undefined
    }

    const one = readyMedia(db, a, 'image')
    expect(kindOf(createPost(db, a, chirp({ mediaIds: [one] })))).toBe('photo')
    expect(codeOf(() => createPost(db, a, chirp({ mediaIds: [one] })))).toBe('media_invalid')
    expect(kindOf(createPost(db, a, chirp({ mediaIds: [readyMedia(db, a, 'image'), readyMedia(db, a, 'image')], body: 'two' })))).toBe('gallery')
    expect(kindOf(createPost(db, a, chirp({ mediaIds: [readyMedia(db, a, 'video')] })))).toBe('short')
    expect(kindOf(createPost(db, a, chirp({ mediaIds: [readyMedia(db, a, 'audio')] })))).toBe('chirp')
    expect(codeOf(() => createPost(db, a, chirp({ mediaIds: [readyMedia(db, b, 'image')] })))).toBe('media_invalid')
    expect(codeOf(() => createPost(db, a, chirp({ mediaIds: [readyMedia(db, a, 'image'), readyMedia(db, a, 'video')] })))).toBe('media_invalid')
    expect(codeOf(() => createPost(db, a, chirp({})))).toBe('empty')
  })

  test('who can view media follows the post, and deleting a post returns its media', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const b = hatchedUser(db, 'bravo')
    const c = hatchedUser(db, 'charlie')
    followUser(db, b, a)
    const loose = readyMedia(db, a, 'image')
    const open = readyMedia(db, a, 'image')
    const flock = readyMedia(db, a, 'image')
    createPost(db, a, chirp({ mediaIds: [open] }))
    const flockPost = createPost(db, a, chirp({ mediaIds: [flock], visibility: 'flock' }))

    expect([canView(db, a, loose), canView(db, c, loose), canView(db, null, loose)]).toEqual([true, false, false])
    expect([canView(db, null, open), canView(db, c, open)]).toEqual([true, true])
    expect([canView(db, b, flock), canView(db, c, flock), canView(db, null, flock)]).toEqual([true, false, false])

    expect(deletePost(db, a, flockPost)).toEqual([flock])
    expect(canView(db, a, flock)).toBe(false)
  })
})

describe('upload pipeline', () => {
  maybe('turns an image into webp variants, strips the original and honours deletion', async () => {
    const db = seededDb()
    const user = hatchedUser(db, 'alpha')
    const dir = mkdtempSync(join(tmpdir(), 'murmur-media-'))
    const worker = createMediaWorker(db, dir, createLogger('error', true))
    const id = await acceptUpload(db, dir, worker, user, await png(), '  a test card  ')
    await worker.idle()

    const row = db.get<{ status: string; mime: string; width: number; alt: string; variants: string }>('SELECT status, mime, width, alt_text AS alt, variants FROM media WHERE id = ?', id)
    expect(row?.status).toBe('ready')
    expect(row?.mime).toBe('image/webp')
    expect(row?.width).toBe(320)
    expect(row?.alt).toBe('a test card')
    expect((JSON.parse(row?.variants ?? '[]') as { name: string }[]).map((item) => item.name)).toEqual(['full', 'thumb'])
    expect(await Bun.file(join(dir, id.slice(-2), id, 'original.bin')).exists()).toBe(false)
    expect(await Bun.file(join(dir, id.slice(-2), id, 'thumb.webp')).exists()).toBe(true)

    await deleteMedia(db, dir, user, id)
    expect(await Bun.file(join(dir, id.slice(-2), id, 'full.webp')).exists()).toBe(false)
  })

  maybe('processes video and audio, and marks junk as failed', async () => {
    const db = seededDb()
    const user = hatchedUser(db, 'alpha')
    const dir = mkdtempSync(join(tmpdir(), 'murmur-media-'))
    const worker = createMediaWorker(db, dir, createLogger('error', true))
    const video = await acceptUpload(db, dir, worker, user, await fixture('v.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=10:duration=1', '-f', 'lavfi', '-i', 'sine=duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']), '')
    const audio = await acceptUpload(db, dir, worker, user, await fixture('a.wav', ['-f', 'lavfi', '-i', 'sine=duration=1']), '')
    const junk = await acceptUpload(db, dir, worker, user, new File([bytesOf(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)], 'x.png'), '')
    await worker.idle()
    const status = (id: string) => db.get<{ status: string; mime: string }>('SELECT status, mime FROM media WHERE id = ?', id)
    expect(status(video)).toEqual({ status: 'ready', mime: 'video/mp4' })
    expect(status(audio)).toEqual({ status: 'ready', mime: 'audio/mp4' })
    expect(status(junk)?.status).toBe('failed')
    expect(await Bun.file(join(dir, junk.slice(-2), junk, 'original.bin')).exists()).toBe(false)
  })

  maybe('rejects fakes, enforces the quota and purges forgotten uploads', async () => {
    const db = seededDb()
    const user = hatchedUser(db, 'alpha')
    const dir = mkdtempSync(join(tmpdir(), 'murmur-media-'))
    const worker = createMediaWorker(db, dir, createLogger('error', true))
    const code = async (file: File) => {
      try { await acceptUpload(db, dir, worker, user, file, '') } catch (error) { return error instanceof MediaError ? error.code : 'other' }
      return undefined
    }
    expect(await code(new File(['<script>alert(1)</script>'], 'evil.png'))).toBe('unsupported')
    expect(await code(new File([], 'empty.png'))).toBe('no_file')
    db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, created_at) VALUES ('Q0000000000000000000000001', ?, 'video', 'ready', 'x/y', 520000000, 'h', 1)", user)
    expect(await code(await png())).toBe('quota')
    expect(await purgeOrphans(db, dir, Date.now())).toBe(1)
  })
})