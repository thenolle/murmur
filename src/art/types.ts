export const slots = ['background', 'aura', 'perch', 'plumage', 'tail', 'wings', 'beak', 'eyes', 'hat', 'trinket', 'frame'] as const
export type Slot = (typeof slots)[number]

export const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const
export type Rarity = (typeof rarities)[number]

export const bodyAnchorNames = ['head', 'eyes', 'beak', 'neck', 'body', 'wing', 'tail', 'feet'] as const
export type BodyAnchorName = (typeof bodyAnchorNames)[number]

export const anchorNames = [...bodyAnchorNames, 'stage'] as const
export type AnchorName = (typeof anchorNames)[number]

export type UnlockRule =
  | { type: 'starter' }
  | { type: 'stat'; key: string; atLeast: number }
  | { type: 'grant'; reason: string }
  | { type: 'shop' }

export const slotDefaults: Record<Slot, { anchor: AnchorName; lift: number; behind: boolean }> = {
  background: { anchor: 'stage', lift: 0, behind: false },
  aura: { anchor: 'stage', lift: 0, behind: false },
  perch: { anchor: 'stage', lift: 0, behind: false },
  plumage: { anchor: 'stage', lift: 0, behind: false },
  frame: { anchor: 'stage', lift: 0, behind: false },
  wings: { anchor: 'wing', lift: 0, behind: false },
  tail: { anchor: 'tail', lift: 0, behind: false },
  beak: { anchor: 'beak', lift: 0, behind: false },
  eyes: { anchor: 'eyes', lift: 0, behind: false },
  hat: { anchor: 'head', lift: -0.55, behind: false },
  trinket: { anchor: 'neck', lift: 0, behind: false }
}

export const layerOrder = ['background', 'aura', 'perch', 'bird', 'plumage', 'wings', 'tail', 'beak', 'eyes', 'hat', 'trinket', 'frame'] as const

export function parseUnlock(text: string): UnlockRule | null {
  if (text === 'starter') return { type: 'starter' }
  if (text === 'shop') return { type: 'shop' }
  const stat = /^stat:([a-z_]+)>=(\d+)$/.exec(text)
  if (stat?.[1] && stat[2]) return { type: 'stat', key: stat[1], atLeast: Number(stat[2]) }
  const grant = /^grant:([a-z0-9._-]+)$/.exec(text)
  if (grant?.[1]) return { type: 'grant', reason: grant[1] }
  return null
}