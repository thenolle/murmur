import { describe, expect, test } from 'bun:test'
import { emptyManifest } from '../../src/art/scan.ts'
import { composeAvatar } from '../../src/avatars/compose.ts'
import { cosmetic, manifestOf } from '../helpers/art.ts'

const input = { speciesId: 'robin', family: 'Paridae', birdIndex: 3, hue: 10, lightness: 6, label: 'Pip', equipped: [] as string[] }

describe('composeAvatar', () => {
  test('several drawings: each bird picks one and is not tinted', () => {
    const art = emptyManifest()
    art.birds.set('robin', { images: ['/a', '/b', '/c'], anchors: {} })
    const view = composeAvatar(art, input)
    expect(view.layers).toHaveLength(1)
    expect(view.layers[0]?.src).toBe('/a')
    expect(view.layers[0]?.style).not.toContain('filter')
    expect(composeAvatar(art, { ...input, birdIndex: 4 }).layers[0]?.src).toBe('/b')
  })

  test('one drawing or a body-type fallback gets a small tint', () => {
    const single = emptyManifest()
    single.birds.set('robin', { images: ['/only'], anchors: {} })
    expect(composeAvatar(single, input).layers[0]?.style).toContain('hue-rotate(10deg) brightness(1.10)')
    const fallback = emptyManifest()
    fallback.archetypes.set('songbird', { images: ['/songbird'], anchors: {} })
    expect(composeAvatar(fallback, input).layers[0]?.src).toBe('/songbird')
  })

  test('no drawing at all gives an empty view with an initial', () => {
    const view = composeAvatar(emptyManifest(), input)
    expect(view.layers).toEqual([])
    expect(view.initial).toBe('P')
  })

  test('hats sit on the head anchor, lifted, and honour scale and nudges', () => {
    const art = manifestOf([cosmetic('hat-cap', 'hat', { type: 'starter' }), cosmetic('hat-big', 'hat', { type: 'starter' }, { scale: 2, dx: 1, dy: -2 })])
    art.archetypes.set('songbird', { images: ['/songbird'], anchors: {} })
    const plain = composeAvatar(art, { ...input, equipped: ['hat-cap'] }).layers.find((layer) => layer.slot === 'hat')
    expect(plain?.style).toContain('left:69.2%')
    expect(plain?.style).toContain('top:26.3%')
    expect(plain?.style).toContain('width:24.1%')
    const big = composeAvatar(art, { ...input, equipped: ['hat-big'] }).layers.find((layer) => layer.slot === 'hat')
    expect(big?.style).toContain('left:70.2%')
    expect(big?.style).toContain('top:24.3%')
    expect(big?.style).toContain('width:48.2%')
  })

  test('a species anchor file overrides the defaults', () => {
    const art = manifestOf([cosmetic('hat-cap', 'hat', { type: 'starter' })])
    art.birds.set('robin', { images: ['/a'], anchors: { head: { x: 10, y: 20, size: 30 } } })
    const layer = composeAvatar(art, { ...input, equipped: ['hat-cap'] }).layers.find((item) => item.slot === 'hat')
    expect(layer?.style).toContain('left:10%')
    expect(layer?.style).toContain('width:30%')
  })

  test('stage items fill the canvas and layers stack in order, with behind items under the bird', () => {
    const art = manifestOf([
      cosmetic('frame-ring', 'frame', { type: 'starter' }),
      cosmetic('hat-cap', 'hat', { type: 'starter' }),
      cosmetic('bg-cream', 'background', { type: 'starter' }),
      cosmetic('cape', 'trinket', { type: 'starter' }, { behind: true })
    ])
    art.archetypes.set('songbird', { images: ['/songbird'], anchors: {} })
    const view = composeAvatar(art, { ...input, equipped: ['frame-ring', 'hat-cap', 'bg-cream', 'cape', 'does-not-exist'] })
    expect(view.layers.map((layer) => layer.slot)).toEqual(['background', 'trinket', 'bird', 'hat', 'frame'])
    expect(view.layers[0]?.style).toContain('width:100%')
  })
})