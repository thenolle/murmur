import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newId } from '../../src/db/ids.ts'
import { ffmpegPath, ffprobePath } from '../../src/media/ffmpeg.ts'
import { acceptUpload, createMediaWorker } from '../../src/media/service.ts'
import { handleReport, strikePoints } from '../../src/moderation/actions.ts'
import { findBlocked, flagBlockedUpload, listBlocked, removeBlocked } from '../../src/moderation/blocklist.ts'
import { ModerationError } from '../../src/moderation/errors.ts'
import { createReport } from '../../src/moderation/reports.ts'
import { createPost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { AppError } from '../../src/runtime/errors.ts'
import { followUser } from '../../src/social/graph.ts'
import { createLogger } from '../../src/runtime/log.ts'
import { createStory } from '../../src/stories/service.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const NOW = Date.UTC(2026, 10, 29, 12)
const maybe = ffmpegPath() !== null && ffprobePath() !== null ? test : test.skip

function world() {
  const db = seededDb()
  const [a, b, c, d, e] = ['alpha', 'bravo', 'charlie', 'delta', 'echo'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string, string]
  db.run("UPDATE users SET role = 'moderator' WHERE id = ?", d)
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", e)
  return { db, a, b, c, mod: { id: d, role: 'moderator' }, admin: { id: e, role: 'admin' } }
}

const chirp = (extra: Partial<PostInput>): PostInput => ({
  kind: 'chirp', body: '', title: null, visibility: 'public', parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: [], ...extra
})

function media(db: ReturnType<typeof seededDb>, owner: string, kind: string, phash: string | null): string {
  const id = newId()
  db.run("INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, phash, created_at) VALUES (?, ?, ?, 'ready', 'x/y', 1, 'h', ?, 1)", id, owner, kind, phash)
  return id
}

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof ModerationError ? error.code : 'other'
  }
  return undefined
}

describe('the blocklist', () => {
  test('matches near duplicates only, and only the admin unblocks', () => {
    const { db, mod, admin } = world()
    db.run("INSERT INTO media_blocklist (phash, reason, created_at) VALUES ('0000000000000000', 'Known image', 1)")
    expect(findBlocked(db, 'f000000000000000')).toBe('Known image')
    expect(findBlocked(db, 'ff00000000000000')).toBeNull()
    expect(listBlocked(db)).toHaveLength(1)
    expect(codeOf(() => removeBlocked(db, mod, '0000000000000000'))).toBe('forbidden')
    removeBlocked(db, admin, '0000000000000000', NOW)
    expect(codeOf(() => removeBlocked(db, admin, '0000000000000000', NOW))).toBe('not_found')
    expect(findBlocked(db, '0000000000000000')).toBeNull()
  })

  test('a blocked upload files a report and pauses uploads for a day', () => {
    const { db, a } = world()
    const id = media(db, a, 'image', '0000000000000000')
    flagBlockedUpload(db, a, id, NOW)
    expect(db.get<{ source: string; priority: number }>("SELECT source, priority FROM reports WHERE target_type = 'media'")).toEqual({ source: 'automation', priority: 5 })
    expect(db.get<{ kind: string }>("SELECT kind FROM user_limits WHERE user_id = ?", a)?.kind).toBe('no_media')
  })

  maybe('stops the same picture at upload and then pauses the account', async () => {
    const { db, a } = world()
    const dir = mkdtempSync(join(tmpdir(), 'murmur-media-'))
    const worker = createMediaWorker(db, dir, createLogger('error', true))
    const out = join(mkdtempSync(join(tmpdir(), 'murmur-fixture-')), 'a.png')
    await Bun.spawn(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=1', '-frames:v', '1', out], { stdout: 'ignore', stderr: 'ignore' }).exited
    const file = async () => new File([await Bun.file(out).bytes()], 'a.png')

    const first = await acceptUpload(db, dir, worker, a, await file(), '')
    await worker.idle()
    const phash = db.get<{ phash: string | null }>('SELECT phash FROM media WHERE id = ?', first)?.phash
    expect(phash).toMatch(/^[0-9a-f]{16}$/)
    if (phash === null || phash === undefined) throw new Error('media phash was not generated')

    db.run("INSERT INTO media_blocklist (phash, reason, created_at) VALUES (?, 'test', 1)", phash)
    const second = await acceptUpload(db, dir, worker, a, await file(), '')
    await worker.idle()
    expect(db.get<{ status: string }>('SELECT status FROM media WHERE id = ?', second)?.status).toBe('removed')
    expect(await Bun.file(join(dir, second.slice(-2), second, 'full.webp')).exists()).toBe(false)
    expect(db.get('SELECT 1 AS found FROM reports WHERE target_id = ?', second)).not.toBeNull()
    await expect(acceptUpload(db, dir, worker, a, await file(), '')).rejects.toBeInstanceOf(AppError)
  })
})

describe('removing reported content', () => {
  test('returns the media to delete, and can blocklist the images', () => {
    const { db, a, b, mod } = world()
    const plain = media(db, a, 'image', null)
    const first = createPost(db, a, chirp({ mediaIds: [plain] }), NOW)
    createReport(db, b, 'post', first, 'spam', '', NOW)
    expect(handleReport(db, mod, 'post', first, { action: 'remove', amount: 0, reason: 'Spam' }, NOW)).toEqual([plain])

    const known = media(db, a, 'image', 'f0f0f0f0f0f0f0f0')
    const second = createPost(db, a, chirp({ mediaIds: [known] }), NOW + 100_000)
    createReport(db, b, 'post', second, 'sexual', '', NOW)
    expect(handleReport(db, mod, 'post', second, { action: 'blocklist', amount: 0, reason: 'Known abusive image' }, NOW)).toEqual([known])
    expect(findBlocked(db, 'f0f0f0f0f0f0f0f1')).toBe('Known abusive image')
    expect(strikePoints(db, a, NOW)).toBe(2)

    const text = createPost(db, a, chirp({ body: 'only words' }), NOW + 200_000)
    createReport(db, b, 'post', text, 'spam', '', NOW)
    expect(codeOf(() => handleReport(db, mod, 'post', text, { action: 'blocklist', amount: 0, reason: 'No images here' }, NOW))).toBe('bad_input')
  })
})

describe('story reports', () => {
  test('need a story you can see, and removal deletes it', () => {
    const { db, a, b, c, mod } = world()
    followUser(db, b, a)
    const story = createStory(db, a, { text: 'hello flock', background: 'paper', audience: 'flock', mediaId: null }, NOW)
    expect(codeOf(() => createReport(db, c, 'story', story, 'spam', '', NOW))).toBe('unknown_target')
    expect(codeOf(() => createReport(db, a, 'story', story, 'spam', '', NOW))).toBe('unknown_target')
    createReport(db, b, 'story', story, 'harassment', '', NOW)
    expect(handleReport(db, mod, 'story', story, { action: 'remove', amount: 0, reason: 'Harassment' }, NOW)).toEqual([])
    expect(db.get('SELECT 1 AS found FROM stories WHERE id = ?', story)).toBeNull()
    expect(strikePoints(db, a, NOW)).toBe(1)
  })
})