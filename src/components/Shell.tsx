/** @jsxImportSource @gambrel/view */
import { Bookmark, Camera, Compass, Film, Gift, House, LogIn, Settings, User } from '@gambrel/icons'
import type { Child } from '@gambrel/view'
import { brand } from '../shared/brand.ts'

type Item = { href: string; label: string; icon: typeof House; more?: boolean }

const current = (path: string, href: string): boolean => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

export function Shell(props: { path: string; handle: string | null; signedIn: boolean; children: Child }): Child {
  const items: Item[] = [
    { href: '/', label: 'Home', icon: House },
    { href: '/explore', label: 'Explore', icon: Compass },
    { href: '/shorts', label: 'Shorts', icon: Film },
    ...(props.signedIn
      ? [
          { href: '/bookmarks', label: 'Saved', icon: Bookmark },
          ...(props.handle !== null ? [{ href: `/u/${props.handle}`, label: 'Me', icon: User }] : []),
          { href: '/media', label: 'Uploads', icon: Camera, more: true },
          { href: '/wardrobe', label: 'Wardrobe', icon: Gift, more: true },
          { href: '/settings', label: 'Settings', icon: Settings, more: true }
        ]
      : [{ href: '/auth/google/login', label: 'Sign in', icon: LogIn }])
  ]
  return (
    <div class="m-app">
      <nav class="m-nav" aria-label="Main">
        <a class="m-brand" href="/">{brand.name}</a>
        {items.map((item) => {
          const Icon = item.icon
          return (
            <a class={item.more ? 'm-more' : ''} href={item.href} aria-current={current(props.path, item.href) ? 'page' : undefined}>
              <Icon size={24} />
              <span>{item.label}</span>
            </a>
          )
        })}
      </nav>
      <div class="m-main">{props.children}</div>
    </div>
  )
}