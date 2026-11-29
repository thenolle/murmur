import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { services } from '../../runtime/services.ts'
import { listMutedWords, listPeople } from '../../social/graph.ts'
import type { Person } from '../../social/graph.ts'
import { socialMessage } from '../../social/messages.ts'
import { getPrivacy, privacyOptions } from '../../social/privacy.ts'
import { notifyGroups, notifyGroupKeys, notifyPreferences } from '../../notifications/notify.ts'

export const beforeLoad = signedIn

type SettingsData = {
  csrfToken: string
  error: string | null
  handle: string
  displayName: string
  bio: string
  visibility: string
  privacy: { key: string; label: string; value: string; options: string[] }[]
  notify: { key: string; label: string; on: boolean }[]
  requests: Person[]
  blocked: Person[]
  muted: Person[]
  words: { id: string; phrase: string; wholeWord: boolean }[]
}

export const loader: Loader<ParamsOf<'/settings'>, SettingsData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fsettings')
  const { db } = services()
  const profile = db.get<{ handle: string; displayName: string; bio: string; visibility: string }>(
    'SELECT handle, display_name AS displayName, bio, visibility FROM profiles WHERE user_id = ?',
    viewer.user.id
  )
  if (!profile) return redirect('/welcome')
  const values = getPrivacy(db, viewer.user.id)
  return {
    csrfToken: viewer.csrfToken,
    error: socialMessage(ctx.context.url.searchParams.get('error')),
    ...profile,
    privacy: privacyOptions().map((option) => ({ key: option.key, label: option.label, value: values[option.key], options: [...option.values] })),
    notify: notifyGroupKeys.map((key) => ({ key, label: notifyGroups[key].label, on: notifyPreferences(db, viewer.user.id)[key] })),
    requests: listPeople(db, viewer.user.id, 'requests'),
    blocked: listPeople(db, viewer.user.id, 'blocked'),
    muted: listPeople(db, viewer.user.id, 'muted'),
    words: listMutedWords(db, viewer.user.id)
  }
}