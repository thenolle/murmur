export const slots = ['background', 'aura', 'perch', 'tail', 'wings', 'plumage', 'beak', 'eyes', 'trinket', 'hat', 'frame'] as const
export type Slot = (typeof slots)[number]

export const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const
export type Rarity = (typeof rarities)[number]

export type UnlockRule =
  | { type: 'starter' }
  | { type: 'stat'; key: string; atLeast: number }
  | { type: 'grant'; reason: string }
  | { type: 'shop' }

export const anchorNames = ['head', 'eye', 'beak', 'neck', 'wing', 'tail'] as const
export type AnchorName = (typeof anchorNames)[number]
export type Point = readonly [number, number]

export const defaultAnchors: Record<AnchorName, Point> = {
  head: [0.72, 0.3],
  eye: [0.77, 0.28],
  beak: [0.88, 0.32],
  neck: [0.66, 0.46],
  wing: [0.48, 0.55],
  tail: [0.2, 0.6]
}

export const slotDefaults: Record<Slot, { anchor: AnchorName | null; scale: number; behind: boolean }> = {
  background: { anchor: null, scale: 1, behind: true },
  aura: { anchor: null, scale: 1, behind: true },
  perch: { anchor: null, scale: 1, behind: true },
  tail: { anchor: 'tail', scale: 0.5, behind: true },
  wings: { anchor: 'wing', scale: 0.6, behind: false },
  plumage: { anchor: null, scale: 1, behind: false },
  beak: { anchor: 'beak', scale: 0.25, behind: false },
  eyes: { anchor: 'eye', scale: 0.3, behind: false },
  trinket: { anchor: 'neck', scale: 0.35, behind: false },
  hat: { anchor: 'head', scale: 0.45, behind: false },
  frame: { anchor: null, scale: 1, behind: false }
}

export const BIRD_Z = 50

export function zIndexFor(slot: string, behind: boolean): number {
  const rank = Math.max(0, (slots as readonly string[]).indexOf(slot))
  return (behind ? 10 : 60) + rank
}