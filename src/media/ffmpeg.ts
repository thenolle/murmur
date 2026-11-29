import { join } from 'node:path'
import { mediaLimits } from './sniff.ts'

export type Variant = { name: string; file: string; mime: string; bytes: number; width: number | null; height: number | null }
export type Probe = { width: number | null; height: number | null; durationMs: number | null; hasVideo: boolean; hasAudio: boolean }
export type Encoded = { variants: Variant[]; width: number | null; height: number | null; durationMs: number | null; mime: string }

export const ffmpegPath = (): string | null => Bun.which('ffmpeg')
export const ffprobePath = (): string | null => Bun.which('ffprobe')

async function run(cmd: string[], timeoutMs: number): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const proc = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'pipe', stdin: 'ignore' })
  const timer = setTimeout(() => proc.kill(), timeoutMs)
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
  clearTimeout(timer)
  return { ok: code === 0, stdout, stderr }
}

async function ffmpeg(args: string[], timeoutMs: number): Promise<void> {
  const bin = ffmpegPath()
  if (bin === null) throw new Error('ffmpeg is not installed')
  const result = await run([bin, '-nostdin', '-y', '-v', 'error', '-threads', '2', ...args], timeoutMs)
  if (!result.ok) throw new Error(result.stderr.slice(0, 300))
}

export async function probe(path: string): Promise<Probe | null> {
  const bin = ffprobePath()
  if (bin === null) return null
  const result = await run([bin, '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', path], 30_000)
  if (!result.ok) return null
  const data = JSON.parse(result.stdout) as { streams?: { codec_type?: string; width?: number; height?: number; duration?: string }[]; format?: { duration?: string } }
  const video = data.streams?.find((stream) => stream.codec_type === 'video')
  const audio = data.streams?.find((stream) => stream.codec_type === 'audio')
  const seconds = Number(data.format?.duration ?? video?.duration ?? audio?.duration)
  return {
    width: video?.width ?? null,
    height: video?.height ?? null,
    durationMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : null,
    hasVideo: video !== undefined,
    hasAudio: audio !== undefined
  }
}

const fit = (edge: number): string => `scale='min(${edge},iw)':'min(${edge},ih)':force_original_aspect_ratio=decrease`

async function variant(folder: string, name: string, file: string, mime: string): Promise<Variant> {
  const path = join(folder, file)
  const info = mime.startsWith('audio/') ? null : await probe(path)
  return { name, file, mime, bytes: Bun.file(path).size, width: info?.width ?? null, height: info?.height ?? null }
}

export async function encode(kind: string, source: string, folder: string, info: Probe): Promise<Encoded> {
  if (kind === 'image') {
    if (!info.hasVideo || !info.width || !info.height || info.width * info.height > mediaLimits.pixels) throw new Error('image rejected')
    await ffmpeg(['-i', source, '-frames:v', '1', '-vf', fit(2048), '-c:v', 'libwebp', '-quality', '80', '-map_metadata', '-1', join(folder, 'full.webp')], 60_000)
    await ffmpeg(['-i', source, '-frames:v', '1', '-vf', fit(480), '-c:v', 'libwebp', '-quality', '70', '-map_metadata', '-1', join(folder, 'thumb.webp')], 60_000)
    const full = await variant(folder, 'full', 'full.webp', 'image/webp')
    return { variants: [full, await variant(folder, 'thumb', 'thumb.webp', 'image/webp')], width: full.width, height: full.height, durationMs: null, mime: 'image/webp' }
  }
  if (kind === 'video') {
    if (!info.hasVideo || info.durationMs === null || info.durationMs > mediaLimits.videoSeconds * 1000) throw new Error('video rejected')
    const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2'
    await ffmpeg(
      ['-i', source, '-vf', `${fit(1280)},${even}`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '28', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-map_metadata', '-1', join(folder, 'full.mp4')],
      900_000
    )
    const at = Math.min(1, info.durationMs / 2000).toFixed(2)
    await ffmpeg(['-ss', at, '-i', source, '-frames:v', '1', '-vf', fit(720), '-c:v', 'libwebp', '-quality', '75', join(folder, 'poster.webp')], 60_000)
    const full = await variant(folder, 'full', 'full.mp4', 'video/mp4')
    return { variants: [full, await variant(folder, 'poster', 'poster.webp', 'image/webp')], width: full.width, height: full.height, durationMs: info.durationMs, mime: 'video/mp4' }
  }
  if (!info.hasAudio || info.durationMs === null || info.durationMs > mediaLimits.audioSeconds * 1000) throw new Error('audio rejected')
  await ffmpeg(['-i', source, '-vn', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-map_metadata', '-1', join(folder, 'full.m4a')], 300_000)
  return { variants: [await variant(folder, 'full', 'full.m4a', 'audio/mp4')], width: null, height: null, durationMs: info.durationMs, mime: 'audio/mp4' }
}