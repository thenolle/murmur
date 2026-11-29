import { BIRD_Z, defaultAnchors, zIndexFor } from './slots.ts'
import type { AnchorName, Point } from './slots.ts'

export type Layer = {
  slot: string
  src: string
  fill: boolean
  left: number
  top: number
  width: number
  behind: boolean
}

export type LayerArt = {
  slot: string
  src: string
  anchor: string | null
  scale: number
  dx: number
  dy: number
  behind: boolean
}

export type AvatarSpec = {
  speciesId: string
  bird: string | null
  hue: number
  brightness: number
  layers: Layer[]
}

const percent = (value: number): number => Math.round(value * 1000) / 10

export function resolveLayer(art: LayerArt, anchors: Readonly<Record<string, Point>>): Layer {
  if (art.anchor === null) {
    return { slot: art.slot, src: art.src, fill: true, left: 50, top: 50, width: 100, behind: art.behind }
  }
  const point: Point = anchors[art.anchor] ?? defaultAnchors[art.anchor as AnchorName] ?? [0.5, 0.5]
  return {
    slot: art.slot,
    src: art.src,
    fill: false,
    left: percent(point[0] + art.dx),
    top: percent(point[1] + art.dy),
    width: percent(art.scale),
    behind: art.behind
  }
}

export function withLayer(spec: AvatarSpec, layer: Layer): AvatarSpec {
  return { ...spec, layers: [...spec.layers.filter((existing) => existing.slot !== layer.slot), layer] }
}

export function layerStyle(layer: Layer): string {
  const z = `z-index:${zIndexFor(layer.slot, layer.behind)}`
  return layer.fill ? z : `${z};left:${layer.left}%;top:${layer.top}%;width:${layer.width}%`
}

export function birdStyle(spec: AvatarSpec): string {
  return `z-index:${BIRD_Z};filter:hue-rotate(${spec.hue}deg) brightness(${spec.brightness})`
}