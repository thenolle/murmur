import { AppError } from '../runtime/errors.ts'

export type Role = 'user' | 'moderator' | 'admin'
export type UserStatus = 'onboarding' | 'active' | 'suspended' | 'banned' | 'deleted'

export const roleRank: Record<Role, number> = { user: 0, moderator: 1, admin: 2 }

export interface AuthUser {
  readonly id: string
  readonly email: string
  readonly role: Role
  readonly status: UserStatus
}

export interface Viewer {
  readonly sessionId: string
  readonly csrfToken: string
  readonly user: AuthUser
}

const viewers = new WeakMap<Request, Viewer | null>()

export function setViewer(request: Request, viewer: Viewer | null): void {
  viewers.set(request, viewer)
}

export function viewerOf(request: Request): Viewer | null {
  return viewers.get(request) ?? null
}

export function hasRole(viewer: Viewer | null, minimum: Role): boolean {
  return viewer !== null && roleRank[viewer.user.role] >= roleRank[minimum]
}

export function requireViewer(request: Request): Viewer {
  const viewer = viewerOf(request)
  if (!viewer) throw new AppError('unauthenticated', 'Sign in to continue')
  return viewer
}

export function requireRole(request: Request, minimum: Role): Viewer {
  const viewer = requireViewer(request)
  if (!hasRole(viewer, minimum)) throw new AppError('forbidden', 'You do not have permission to do this')
  return viewer
}