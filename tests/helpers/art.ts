import { emptyManifest } from '../../src/art/scan.ts'
import type { ArtManifest, CosmeticArt } from '../../src/art/scan.ts'
import { slotDefaults } from '../../src/art/types.ts'
import type { Slot, UnlockRule } from '../../src/art/types.ts'

export function cosmetic(id: string, slot: Slot, rule: UnlockRule, extra: Partial<CosmeticArt> = {}): CosmeticArt {
  const defaults = slotDefaults[slot]
  return {
    id, slot, name: id, rarity: 'common', src: `/art/cosmetics/${slot}/${id}.webp`, rule,
    price: rule.type === 'shop' ? 400 : null, speciesId: null, anchor: defaults.anchor,
    scale: 1, dx: 0, dy: 0, behind: defaults.behind, ...extra
  }
}

export function manifestOf(items: CosmeticArt[]): ArtManifest {
  const manifest = emptyManifest()
  for (const item of items) {
    manifest.cosmetics.push(item)
    manifest.byId.set(item.id, item)
  }
  manifest.signature = items.map((item) => item.id).join(',')
  return manifest
}

export function testManifest(): ArtManifest {
  return manifestOf([
    cosmetic('bg-cream', 'background', { type: 'starter' }),
    cosmetic('perch-branch', 'perch', { type: 'starter' }),
    cosmetic('hat-cap', 'hat', { type: 'starter' }),
    cosmetic('trinket-scarf', 'trinket', { type: 'starter' }),
    cosmetic('hat-flower', 'hat', { type: 'stat', key: 'posts', atLeast: 1 }),
    cosmetic('frame-ring', 'frame', { type: 'stat', key: 'days_active', atLeast: 3 }),
    cosmetic('hat-halo', 'hat', { type: 'grant', reason: 'event.first-migration' }),
    cosmetic('hat-crown', 'hat', { type: 'grant', reason: 'minigame.champion' }),
    cosmetic('bg-slate', 'background', { type: 'shop' })
  ])
}