import { ffmpegPath } from './ffmpeg.ts'

export function hashFromGray(pixels: Uint8Array): string {
  const mean = pixels.reduce((sum, value) => sum + value, 0) / pixels.length
  let bits = 0n
  for (const pixel of pixels) bits = (bits << 1n) | (pixel > mean ? 1n : 0n)
  return bits.toString(16).padStart(16, '0')
}

export function hamming(a: string, b: string): number {
  let differing = BigInt(`0x${a}`) ^ BigInt(`0x${b}`)
  let count = 0
  while (differing > 0n) {
    count += Number(differing & 1n)
    differing >>= 1n
  }
  return count
}

export async function averageHash(path: string): Promise<string | null> {
  const bin = ffmpegPath()
  if (bin === null) return null
  const proc = Bun.spawn(
    [bin, '-nostdin', '-v', 'error', '-i', path, '-frames:v', '1', '-vf', 'scale=8:8:flags=area,format=gray', '-f', 'rawvideo', '-'],
    { stdout: 'pipe', stderr: 'ignore', stdin: 'ignore' }
  )
  const timer = setTimeout(() => proc.kill(), 30_000)
  const [pixels, code] = await Promise.all([new Response(proc.stdout).arrayBuffer(), proc.exited])
  clearTimeout(timer)
  return code === 0 && pixels.byteLength === 64 ? hashFromGray(new Uint8Array(pixels)) : null
}