import type { Context } from '@gambrel/core'
import { deny, redirect } from '@gambrel/router'
import type { Guard, RouteParams } from '@gambrel/router'
import { hasRole, viewerOf } from './viewer.ts'
import type { Role } from './viewer.ts'

export function guardRole(minimum: Role): Guard<RouteParams, Context> {
  return (ctx) => {
    const viewer = viewerOf(ctx.context.request)
    if (!viewer) {
      const target = ctx.context.url.pathname + ctx.context.url.search
      return redirect(`/auth/google/login?return_to=${encodeURIComponent(target)}`)
    }
    if (!hasRole(viewer, minimum)) return deny(403, 'You do not have access to this page')
    return undefined
  }
}

export const signedIn = guardRole('user')
export const moderatorsOnly = guardRole('moderator')
export const adminOnly = guardRole('admin')