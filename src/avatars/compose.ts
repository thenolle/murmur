import { defaultAnchors } from '../art/anchors.ts'
import type { Anchors } from '../art/anchors.ts'
import { archetypeFor } from '../art/archetypes.ts'
import type { ArtManifest, CosmeticArt } from '../art/scan.ts'
import { layerOrder, slotDefaults } from '../art/types.ts'
import type { AvatarLayer, AvatarView } from './types.ts'

export interface ComposeInput {
  readonly speciesId: string
  readonly family: string
  readonly birdIndex: number
  readonly hue: number
  readonly lightness: number
  readonly label: string
  readonly equipped: readonly string[]
}

const n = (value: number): number => Math.round(value * 10) / 10
const stage = 'left:0;top:0;width:100%;height:100%;object-fit:contain'

function placement(cosmetic: CosmeticArt, anchors: Anchors): string {
  if (cosmetic.anchor === 'stage') return stage
  const base = anchors[cosmetic.anchor]
  const defaults = slotDefaults[cosmetic.slot]
  const lift = cosmetic.anchor === defaults.anchor ? defaults.lift * base.size : 0
  return `left:${n(base.x + cosmetic.dx)}%;top:${n(base.y + cosmetic.dy + lift)}%;width:${n(base.size * cosmetic.scale)}%;transform:translate(-50%,-50%)`
}

export function composeAvatar(art: ArtManifest, input: ComposeInput): AvatarView {
  const initial = [...input.label][0]?.toUpperCase() ?? '?'
  const archetype = archetypeFor(input.family)
  const own = art.birds.get(input.speciesId)
  const fallback = art.archetypes.get(archetype)
  const drawings = own?.images ?? []
  const birdSrc = drawings.length > 0 ? drawings[input.birdIndex % drawings.length] : fallback?.images[0]
  if (birdSrc === undefined) return { label: input.label, initial, layers: [] }

  const anchors: Anchors = { ...defaultAnchors[archetype], ...fallback?.anchors, ...own?.anchors }
  const tint = drawings.length < 2 ? `;filter:hue-rotate(${input.hue}deg) brightness(${(1 + input.lightness / 60).toFixed(2)})` : ''
  const birdIndex = layerOrder.indexOf('bird')

  const entries: { rank: number; layer: AvatarLayer }[] = [{ rank: birdIndex, layer: { slot: 'bird', src: birdSrc, style: stage + tint } }]
  for (const id of input.equipped) {
    const cosmetic = art.byId.get(id)
    if (!cosmetic) continue
    const slotIndex = layerOrder.indexOf(cosmetic.slot)
    const rank = cosmetic.behind ? birdIndex - 0.5 + slotIndex / 100 : slotIndex
    entries.push({ rank, layer: { slot: cosmetic.slot, src: cosmetic.src, style: placement(cosmetic, anchors) } })
  }
  entries.sort((a, b) => a.rank - b.rank)
  return { label: input.label, initial, layers: entries.map((entry) => entry.layer) }
}