import { afterEach, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createArtStore, scanArt } from '../../src/art/scan.ts'
import { species } from '../../src/birds/data/species.ts'

const id = species[0]?.id ?? ''
let root = ''

async function fresh(): Promise<string> {
  root = await mkdtemp(join(tmpdir(), 'murmur-art-'))
  return root
}

async function put(rel: string, content = ''): Promise<void> {
  const full = join(root, rel)
  await mkdir(dirname(full), { recursive: true })
  await writeFile(full, content)
}

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = ''
})

describe('scanArt', () => {
  test('finds birds, variants, body-type fallbacks and anchor overrides', async () => {
    await fresh()
    await put(`birds/${id}/10.webp`)
    await put(`birds/${id}/2.webp`)
    await put(`birds/${id}.json`, JSON.stringify({ head: { x: 10, y: 20, size: 30 } }))
    await put('birds/_archetypes/songbird.png')
    const manifest = scanArt(root)
    expect(manifest.birds.get(id)?.images).toEqual([`/art/birds/${id}/2.webp`, `/art/birds/${id}/10.webp`])
    expect(manifest.birds.get(id)?.anchors.head).toEqual({ x: 10, y: 20, size: 30 })
    expect(manifest.archetypes.get('songbird')?.images).toEqual(['/art/birds/_archetypes/songbird.png'])
    expect(manifest.problems).toEqual([])
  })

  test('gives a bare cosmetic sensible defaults and a notice', async () => {
    await fresh()
    await put('cosmetics/hat/hat-cap.webp')
    const manifest = scanArt(root)
    const hat = manifest.byId.get('hat-cap')
    expect(hat).toMatchObject({ slot: 'hat', name: 'Hat cap', rarity: 'common', anchor: 'head', scale: 1, dx: 0, dy: 0, behind: false, price: null })
    expect(hat?.rule).toEqual({ type: 'starter' })
    expect(manifest.notices).toHaveLength(1)
  })

  test('reads sidecars', async () => {
    await fresh()
    await put('cosmetics/hat/hat-crown.webp')
    await put('cosmetics/hat/hat-crown.json', JSON.stringify({ name: 'Champion crown', rarity: 'legendary', unlock: 'grant:minigame.champion', scale: 1.2, dy: -2 }))
    await put('cosmetics/background/bg-slate.webp')
    await put('cosmetics/background/bg-slate.json', JSON.stringify({ price: 400 }))
    await put('cosmetics/aura/aura-glow.webp')
    await put('cosmetics/aura/aura-glow.json', JSON.stringify({ unlock: 'stat:posts>=500', behind: true }))
    const manifest = scanArt(root)
    expect(manifest.byId.get('hat-crown')).toMatchObject({ name: 'Champion crown', rarity: 'legendary', rule: { type: 'grant', reason: 'minigame.champion' }, scale: 1.2, dy: -2 })
    expect(manifest.byId.get('bg-slate')).toMatchObject({ rule: { type: 'shop' }, price: 400 })
    expect(manifest.byId.get('aura-glow')).toMatchObject({ rule: { type: 'stat', key: 'posts', atLeast: 500 }, behind: true })
    expect(manifest.problems).toEqual([])
  })

  test('prefers webp over png', async () => {
    await fresh()
    await put(`birds/${id}.png`)
    await put(`birds/${id}.webp`)
    expect(scanArt(root).birds.get(id)?.images).toEqual([`/art/birds/${id}.webp`])
  })

  test('reports every kind of mistake without crashing', async () => {
    await fresh()
    await put('cosmetics/hat/ghost.json', '{}')
    await put('cosmetics/hat/bad.webp')
    await put('cosmetics/hat/bad.json', '{')
    await put('cosmetics/cape/x.webp')
    await put('birds/not-a-bird.webp')
    await put('cosmetics/hat/odd.webp')
    await put('cosmetics/hat/odd.json', JSON.stringify({ unlock: 'whenever' }))
    await put('cosmetics/hat/typo.webp')
    await put('cosmetics/hat/typo.json', JSON.stringify({ colour: 'red' }))
    await put('cosmetics/hat/paid.webp')
    await put('cosmetics/hat/paid.json', JSON.stringify({ unlock: 'shop' }))
    await put(`birds/${id}.jpg`)
    await put('cosmetics/hat/Big.webp')
    await put('cosmetics/hat/twin.webp')
    await put('cosmetics/eyes/twin.webp')
    const manifest = scanArt(root)
    for (const snippet of ['ghost.json', 'bad.json', 'cape', 'not-a-bird', 'odd.json', 'colour', 'paid.json', '.jpg', 'Big', 'twin']) {
      expect(manifest.problems.some((problem) => problem.includes(snippet))).toBe(true)
    }
    expect(manifest.byId.has('odd')).toBe(false)
    expect(manifest.byId.has('twin')).toBe(true)
  })

  test('a missing folder is just empty', () => {
    expect(scanArt('definitely-not-here').cosmetics).toEqual([])
  })
})

describe('createArtStore', () => {
  test('rescans and notifies only when cosmetics change', async () => {
    await fresh()
    const seen: number[] = []
    const store = createArtStore(root, 0, (manifest) => seen.push(manifest.cosmetics.length))
    expect(seen).toEqual([0])
    store.get()
    expect(seen).toEqual([0])
    await put('cosmetics/hat/hat-cap.webp')
    await Bun.sleep(5)
    expect(store.get().cosmetics).toHaveLength(1)
    expect(seen).toEqual([0, 1])
    store.get()
    expect(seen).toEqual([0, 1])
  })
})