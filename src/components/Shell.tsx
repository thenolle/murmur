/** @jsxImportSource @gambrel/view */
import { Bell, Bookmark, Calendar, Camera, Compass, Film, Gift, Globe, House, Leaf, List, ListChecks, LogIn, Map, MessageCircle, Settings, ShoppingBag, User, Users, Wallet } from '@gambrel/icons'
import type { Child } from '@gambrel/view'
import { brand } from '../shared/brand.ts'
import { Gamepad2 } from './icons/Gamepad2.tsx'

type Item = { href: string; label: string; icon: typeof House; more?: boolean; badge?: number; live?: 'messages' | 'notifications' }

const current = (path: string, href: string): boolean => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`))

export function Shell(props: { path: string; handle: string | null; signedIn: boolean; unread: number; messages: number; children: Child }): Child {
  const items: Item[] = [
    { href: '/', label: 'Home', icon: House },
    { href: '/explore', label: 'Explore', icon: Compass },
    { href: '/shorts', label: 'Shorts', icon: Film },
    { href: '/species', label: 'Species', icon: Leaf, more: true },
    ...(props.signedIn
      ? [
          { href: '/messages', label: 'Messages', icon: MessageCircle, badge: props.messages, live: 'messages' as const },
          { href: '/notifications', label: 'Alerts', icon: Bell, badge: props.unread, live: 'notifications' as const },
          ...(props.handle !== null ? [{ href: `/u/${props.handle}`, label: 'Me', icon: User }] : []),
          { href: '/bookmarks', label: 'Saved', icon: Bookmark, more: true },
          { href: '/lists', label: 'Lists', icon: List, more: true },
          { href: '/journey', label: 'Journey', icon: Map, more: true },
          { href: '/life-list', label: 'Life list', icon: ListChecks, more: true },
          { href: '/media', label: 'Uploads', icon: Camera, more: true },
          { href: '/wardrobe', label: 'Wardrobe', icon: Gift, more: true },
          { href: '/nests', label: 'Nests', icon: Users, more: true },
          { href: '/events', label: 'Events', icon: Calendar, more: true },
          { href: '/regions', label: 'Regions', icon: Globe, more: true },
          { href: '/wallet', label: 'Wallet', icon: Wallet, more: true },
          { href: '/minigames', label: 'Games', icon: Gamepad2, more: true },
          { href: '/shop', label: 'Shop', icon: ShoppingBag, more: true },
          { href: '/settings', label: 'Settings', icon: Settings, more: true }
        ]
      : [
          { href: '/nests', label: 'Nests', icon: Users },
          { href: '/regions', label: 'Regions', icon: Globe },
          { href: '/auth/google/login', label: 'Sign in', icon: LogIn }
        ])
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
              {item.live !== undefined ? (
                <span class="m-badge" data-badge={item.live} hidden={!item.badge} aria-label={`${item.badge ?? 0} unread`}>{(item.badge ?? 0) > 99 ? '99+' : (item.badge ?? 0)}</span>
              ) : null}
            </a>
          )
        })}
      </nav>
      <div class="m-main">{props.children}</div>
    </div>
  )
}