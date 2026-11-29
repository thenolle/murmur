export type Sniffed = { kind: 'image' | 'video' | 'audio'; mime: string }

export const mediaLimits = {
  image: 15 * 1024 * 1024,
  video: 60 * 1024 * 1024,
  audio: 20 * 1024 * 1024,
  pixels: 50_000_000,
  videoSeconds: 180,
  audioSeconds: 600,
  quotaBytes: 500 * 1024 * 1024,
  inFlight: 20
} as const

const text = (bytes: Uint8Array, from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to))

export function sniff(bytes: Uint8Array): Sniffed | null {
  if (bytes.length < 12) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { kind: 'image', mime: 'image/jpeg' }
  if (text(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return { kind: 'image', mime: 'image/png' }
  if (text(bytes, 0, 4) === 'GIF8') return { kind: 'image', mime: 'image/gif' }
  if (text(bytes, 0, 4) === 'RIFF') {
    const form = text(bytes, 8, 12)
    if (form === 'WEBP') return { kind: 'image', mime: 'image/webp' }
    if (form === 'WAVE') return { kind: 'audio', mime: 'audio/wav' }
  }
  if (text(bytes, 4, 8) === 'ftyp') {
    const brand = text(bytes, 8, 12)
    if (brand === 'avif' || brand === 'avis') return { kind: 'image', mime: 'image/avif' }
    if (brand.startsWith('M4A') || brand === 'M4B ') return { kind: 'audio', mime: 'audio/mp4' }
    return { kind: 'video', mime: 'video/mp4' }
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { kind: 'video', mime: 'video/webm' }
  if (text(bytes, 0, 4) === 'OggS') return { kind: 'audio', mime: 'audio/ogg' }
  if (text(bytes, 0, 4) === 'fLaC') return { kind: 'audio', mime: 'audio/flac' }
  if (text(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) return { kind: 'audio', mime: 'audio/mpeg' }
  return null
}