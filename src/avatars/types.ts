export type AvatarLayer = { slot: string; src: string; style: string }

export type AvatarView = {
  label: string
  initial: string
  layers: AvatarLayer[]
}