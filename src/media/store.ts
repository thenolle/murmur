import { rm } from 'node:fs/promises'
import { join } from 'node:path'

export const validMediaId = (id: string): boolean => /^[0-9A-Z]{26}$/.test(id)

export const mediaFolder = (dir: string, id: string): string => join(dir, id.slice(-2), id)

export async function removeMedia(dir: string, ids: readonly string[]): Promise<void> {
  await Promise.all(ids.filter(validMediaId).map((id) => rm(mediaFolder(dir, id), { recursive: true, force: true })))
}

export function fileResponse(file: ReturnType<typeof Bun.file>, mime: string, range: string | null): Response {
  const size = file.size
  const headers = {
    'content-type': mime,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff'
  }
  const match = range === null ? null : /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match) return new Response(file, { headers: { ...headers, 'content-length': String(size) } })
  const [, from = '', to = ''] = match
  const start = from === '' ? Math.max(size - Number(to), 0) : Number(from)
  const end = from === '' || to === '' ? size - 1 : Math.min(Number(to), size - 1)
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) }
  })
}