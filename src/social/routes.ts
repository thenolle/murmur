import type { App } from '@gambrel/core'
import { redirectTo, safeReturnTo } from '../auth/http.ts'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { removeMedia } from '../media/store.ts'
import { v } from '../runtime/validate.ts'
import type { Schema } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { RateLimiter, enforce } from '../security/ratelimit.ts'
import { AccountError, deleteAccount, exportUserData } from './account.ts'
import {
  GraphError, addMutedWord, blockUser, followUser, muteUser, removeFollower, removeMutedWord,
  respondToRequest, setClose, unblockUser, unfollowUser, unmuteUser, userIdOfHandle
} from './graph.ts'
import { privacyKeys, privacySettings, setPrivacy } from './privacy.ts'
import { ProfileError, updateProfile } from './profile.ts'

const base = { csrf: v.string(), back: v.optional(v.string({ max: 200 })) }
const withHandle = v.object({ ...base, handle: v.string({ max: 40 }) })

const privacyShape: Record<string, Schema<string>> = {
  ...base,
  ...Object.fromEntries(privacyKeys.map((key) => [key, v.oneOf(privacySettings[key].values)]))
} as Record<string, Schema<string>>

const exportLimit = new RateLimiter(3, 3_600_000)

function codeOf(error: unknown): string | null {
  return error instanceof GraphError || error instanceof ProfileError || error instanceof AccountError ? error.code : null
}

function outcome(back: string, run: () => void): Response {
  try {
    run()
    return redirectTo(back, [], 303)
  } catch (error) {
    const code = codeOf(error)
    if (code === null) throw error
    return redirectTo(`${back}${back.includes('?') ? '&' : '?'}error=${code}`, [], 303)
  }
}

const backTo = (value: string | undefined, fallback: string): string => (value ? safeReturnTo(value) : fallback)

export function registerSocialRoutes(app: App, deps: { readonly db: Db; readonly mediaDir: string }): App {
  const { db, mediaDir } = deps

  const relate = (path: string, run: (me: string, other: string) => void) =>
    app.post(path, async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, withHandle)
      return outcome(backTo(form.back, `/u/${form.handle}`), () => run(viewer.user.id, userIdOfHandle(db, form.handle)))
    })

  relate('/social/follow', (me, other) => void followUser(db, me, other))
  relate('/social/unfollow', (me, other) => unfollowUser(db, me, other))
  relate('/social/remove-follower', (me, other) => removeFollower(db, me, other))
  relate('/social/block', (me, other) => blockUser(db, me, other))
  relate('/social/unblock', (me, other) => unblockUser(db, me, other))
  relate('/social/mute', (me, other) => muteUser(db, me, other, null))
  relate('/social/unmute', (me, other) => unmuteUser(db, me, other))

  app.post('/social/respond', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, handle: v.string({ max: 40 }), accept: v.oneOf(['yes', 'no'] as const) }))
    return outcome(backTo(form.back, '/settings'), () => respondToRequest(db, viewer.user.id, userIdOfHandle(db, form.handle), form.accept === 'yes'))
  })

  app.post('/social/close', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, handle: v.string({ max: 40 }), on: v.oneOf(['yes', 'no'] as const) }))
    return outcome(backTo(form.back, '/settings'), () => setClose(db, viewer.user.id, userIdOfHandle(db, form.handle), form.on === 'yes'))
  })

  app.post('/social/word-add', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, phrase: v.string({ max: 200, trim: false }), whole: v.optional(v.string({ max: 3 })) }))
    return outcome('/settings', () => addMutedWord(db, viewer.user.id, form.phrase, form.whole === 'on'))
  })

  app.post('/social/word-remove', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }) }))
    return outcome('/settings', () => removeMutedWord(db, viewer.user.id, form.id))
  })

  app.post('/settings/profile', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(
      context.request,
      v.object({ ...base, displayName: v.string({ max: 200, trim: false }), bio: v.string({ max: 2000, trim: false }), visibility: v.string({ max: 20 }) })
    )
    return outcome('/settings', () => updateProfile(db, viewer.user.id, form))
  })

  app.post('/settings/privacy', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object(privacyShape))
    const settings = Object.fromEntries(privacyKeys.map((key) => [key, form[key]!]))
    return outcome('/settings', () => setPrivacy(db, viewer.user.id, settings))
  })

  app.get('/settings/export', (context) => {
    const viewer = requireViewer(context.request)
    enforce(exportLimit, viewer.user.id)
    const handle = db.get<{ handle: string }>('SELECT handle FROM profiles WHERE user_id = ?', viewer.user.id)?.handle ?? 'account'
    return new Response(JSON.stringify(exportUserData(db, viewer.user.id), null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="murmur-export-${handle}.json"`,
        'cache-control': 'private, no-store'
      }
    })
  })

  app.post('/settings/delete', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, confirm: v.string({ max: 40 }) }))
    try {
      await removeMedia(mediaDir, deleteAccount(db, viewer.user.id, form.confirm))
      return redirectTo('/', [], 303)
    } catch (error) {
      if (!(error instanceof AccountError)) throw error
      return redirectTo(`/settings?error=${error.code}`, [], 303)
    }
  })

  return app
}