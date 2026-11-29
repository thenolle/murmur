import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from '../db/database.ts'
import { newId } from '../db/ids.ts'
import type { Logger } from '../runtime/log.ts'
import { findBlocked, flagBlockedUpload } from '../moderation/blocklist.ts'
import { assertAllowed } from '../moderation/limits.ts'
import { encode, ffmpegPath, ffprobePath, probe } from './ffmpeg.ts'
import { averageHash } from './hash.ts'
import { mediaLimits, sniff } from './sniff.ts'
import { mediaFolder, removeMedia } from './store.ts'
import { mediaInUse } from './usage.ts'

type MediaErrorCode = 'no_file' | 'unsupported' | 'too_large' | 'quota' | 'busy' | 'bad_alt' | 'not_found' | 'in_use' | 'no_ffmpeg'

export class MediaError extends Error {
  readonly code: MediaErrorCode

  constructor(code: MediaErrorCode) {
    super(code)
    this.name = 'MediaError'
    this.code = code
  }
}

const messages: Record<string, string> = {
  no_file: 'Choose a file first.',
  unsupported: 'That file type is not supported. Use JPEG, PNG, GIF, WebP, AVIF, MP4, WebM, MP3, M4A, OGG, WAV or FLAC.',
  too_large: 'That file is too large (images 15 MB, audio 20 MB, video 60 MB).',
  quota: 'You have used your 500 MB of storage. Delete something first.',
  busy: 'You already have 20 uploads processing. Wait a moment.',
  bad_alt: 'Descriptions can be up to 500 characters.',
  not_found: 'That upload could not be found.',
  in_use: 'That upload is attached to a post. Delete the post first.',
  no_ffmpeg: 'Uploads are unavailable: ffmpeg is not installed on this server.'
}

export const mediaMessage = (code: string | null): string | null => (code === null ? null : (messages[code] ?? null))

async function processMedia(db: Db, dir: string, id: string, now: number = Date.now()): Promise<void> {
  const row = db.get<{ kind: string; ownerId: string }>("SELECT kind, owner_id AS ownerId FROM media WHERE id = ? AND status IN ('pending', 'processing')", id)
  if (!row) return
  db.run("UPDATE media SET status = 'processing' WHERE id = ?", id)
  const folder = mediaFolder(dir, id)
  try {
    const source = join(folder, 'original.bin')
    const info = await probe(source)
    if (info === null) throw new Error('unreadable')
    const result = await encode(row.kind, source, folder, info)
    await rm(source, { force: true })
    const still = row.kind === 'image' ? 'full.webp' : row.kind === 'video' ? 'poster.webp' : null
    const phash = still === null ? null : await averageHash(join(folder, still))
    if (phash !== null && findBlocked(db, phash) !== null) {
      await rm(folder, { recursive: true, force: true })
      db.run("UPDATE media SET status = 'removed', bytes = 0, phash = ?, processed_at = ? WHERE id = ?", phash, now, id)
      flagBlockedUpload(db, row.ownerId, id, now)
      return
    }
    db.run(
      `UPDATE media SET status = 'ready', mime = ?, bytes = ?, width = ?, height = ?, duration_ms = ?, variants = ?, storage_key = ?, phash = ?, processed_at = ? WHERE id = ?`,
      result.mime, result.variants.reduce((sum, item) => sum + item.bytes, 0), result.width, result.height, result.durationMs,
      JSON.stringify(result.variants), `${id.slice(-2)}/${id}`, phash, now, id
    )
  } catch {
    await rm(folder, { recursive: true, force: true })
    db.run("UPDATE media SET status = 'failed', bytes = 0, processed_at = ? WHERE id = ?", now, id)
  }
}

export function createMediaWorker(db: Db, dir: string, log: Logger) {
  const queue: string[] = []
  let running = false
  let waiting: (() => void)[] = []

  async function drain(): Promise<void> {
    if (running) return
    running = true
    while (queue.length > 0) {
      const id = queue.shift() ?? ''
      await processMedia(db, dir, id).catch((error: unknown) => log.error('media processing crashed', { id, error }))
    }
    running = false
    for (const resolve of waiting.splice(0)) resolve()
  }

  return {
    enqueue(id: string): void {
      queue.push(id)
      void drain()
    },
    resume(): void {
      for (const row of db.all<{ id: string }>("SELECT id FROM media WHERE status IN ('pending', 'processing') ORDER BY created_at")) queue.push(row.id)
      void drain()
    },
    idle(): Promise<void> {
      return running || queue.length > 0 ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve()
    }
  }
}

export type MediaWorker = ReturnType<typeof createMediaWorker>

export async function acceptUpload(db: Db, dir: string, worker: MediaWorker, userId: string, file: File, rawAlt: string, now: number = Date.now()): Promise<string> {
  assertAllowed(db, userId, 'no_media')
  if (ffmpegPath() === null || ffprobePath() === null) throw new MediaError('no_ffmpeg')
  if (file.size === 0) throw new MediaError('no_file')
  if (file.size > mediaLimits.video) throw new MediaError('too_large')
  const alt = rawAlt.normalize('NFC').replace(/\s+/g, ' ').trim()
  if ([...alt].length > 500 || /\p{C}/u.test(alt)) throw new MediaError('bad_alt')

  const bytes = new Uint8Array(await file.arrayBuffer())
  const found = sniff(bytes)
  if (found === null) throw new MediaError('unsupported')
  if (bytes.length > mediaLimits[found.kind]) throw new MediaError('too_large')

  const usage = db.get<{ used: number | null; busy: number | null }>(
    "SELECT SUM(bytes) AS used, SUM(status IN ('pending', 'processing')) AS busy FROM media WHERE owner_id = ? AND status != 'removed'",
    userId
  )
  if ((usage?.used ?? 0) + bytes.length > mediaLimits.quotaBytes) throw new MediaError('quota')
  if ((usage?.busy ?? 0) >= mediaLimits.inFlight) throw new MediaError('busy')

  const id = newId(now)
  const hash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
  db.run(
    "INSERT INTO media (id, owner_id, kind, status, mime, bytes, content_hash, alt_text, created_at) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?)",
    id, userId, found.kind, found.mime, bytes.length, hash, alt, now
  )
  try {
    await mkdir(mediaFolder(dir, id), { recursive: true })
    await Bun.write(join(mediaFolder(dir, id), 'original.bin'), bytes)
  } catch (error) {
    db.run('DELETE FROM media WHERE id = ?', id)
    throw error
  }
  worker.enqueue(id)
  return id
}

export function setAlt(db: Db, userId: string, id: string, rawAlt: string): void {
  const alt = rawAlt.normalize('NFC').replace(/\s+/g, ' ').trim()
  if ([...alt].length > 500 || /\p{C}/u.test(alt)) throw new MediaError('bad_alt')
  if (db.run('UPDATE media SET alt_text = ? WHERE id = ? AND owner_id = ?', alt, id, userId).changes === 0) throw new MediaError('not_found')
}

export async function deleteMedia(db: Db, dir: string, userId: string, id: string): Promise<void> {
  const row = db.get<{ attached: number }>(
    `SELECT ${mediaInUse('m')} AS attached FROM media m WHERE m.id = ? AND m.owner_id = ?`,
    id, userId
  )
  if (!row) throw new MediaError('not_found')
  if (row.attached === 1) throw new MediaError('in_use')
  db.run('DELETE FROM media WHERE id = ?', id)
  await removeMedia(dir, [id])
}

export async function purgeOrphans(db: Db, dir: string, now: number = Date.now()): Promise<number> {
  const rows = db.all<{ id: string }>(
     `SELECT id FROM media m WHERE NOT ${mediaInUse('m')}
       AND (m.created_at < ? OR (m.status = 'failed' AND m.created_at < ?))`,
    now - 24 * 3_600_000, now - 3_600_000
  )
  for (const row of rows) db.run('DELETE FROM media WHERE id = ?', row.id)
  await removeMedia(dir, rows.map((row) => row.id))
  return rows.length
}