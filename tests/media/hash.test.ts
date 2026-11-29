import { describe, expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ffmpegPath } from '../../src/media/ffmpeg.ts'
import { averageHash, hamming, hashFromGray } from '../../src/media/hash.ts'

const maybe = ffmpegPath() !== null ? test : test.skip

async function picture(name: string, filter: string): Promise<string> {
  const out = join(mkdtempSync(join(tmpdir(), 'murmur-hash-')), name)
  await Bun.spawn(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', filter, '-frames:v', '1', out], { stdout: 'ignore', stderr: 'ignore' }).exited
  return out
}

const half = (size: string, x: number, width: number, height: number) =>
  `color=c=black:s=${size},drawbox=x=${x}:y=0:w=${width}:h=${height}:color=white:t=fill`

describe('perceptual hash', () => {
  test('counts differing bits and thresholds against the mean', () => {
    expect(hamming('0000000000000000', '0000000000000001')).toBe(1)
    expect(hamming('ffffffffffffffff', '0000000000000000')).toBe(64)
    const pixels = new Uint8Array(64)
    pixels.fill(255, 32)
    expect(hashFromGray(pixels)).toBe('00000000ffffffff')
    expect(hashFromGray(new Uint8Array(64).fill(90))).toBe('0000000000000000')
  })

  maybe('survives resizing and re-encoding but separates different pictures', async () => {
    const left = await averageHash(await picture('a.png', half('64x64', 0, 32, 64)))
    const big = await averageHash(await picture('b.jpg', half('300x200', 0, 150, 200)))
    const right = await averageHash(await picture('c.png', half('64x64', 32, 32, 64)))
    expect(left).toBe('f0f0f0f0f0f0f0f0')
    expect(hamming(left ?? '', big ?? '')).toBeLessThanOrEqual(2)
    expect(hamming(left ?? '', right ?? '')).toBeGreaterThanOrEqual(60)
    expect(await averageHash(join(tmpdir(), 'does-not-exist.png'))).toBeNull()
  })
})