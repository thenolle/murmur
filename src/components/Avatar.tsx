/** @jsxImportSource @gambrel/view */
import type { Child } from '@gambrel/view'
import type { AvatarView } from '../avatars/types.ts'

export function Avatar(props: { view: AvatarView; size: number }): Child {
  const { view, size } = props
  return (
    <span class="m-avatar" style={`width:${size}px;height:${size}px`} role="img" aria-label={view.label}>
      {view.layers.length === 0 ? (
        <span class="m-avatar-empty" aria-hidden="true">{view.initial}</span>
      ) : (
        view.layers.map((layer) => <img class="m-layer" src={layer.src} alt="" decoding="async" style={layer.style} />)
      )}
    </span>
  )
}