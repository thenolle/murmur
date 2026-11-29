import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { clearInbox } from './inbox.ts'
import { setNotifyPreferences } from './notify.ts'

const onOff = v.oneOf(['on', 'off'] as const)

export function registerNotificationRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/notifications/clear', async (context) => {
      const viewer = requireViewer(context.request)
      await readForm(context.request, v.object({ csrf: v.string() }))
      return formOutcome('/notifications', () => clearInbox(db, viewer.user.id), () => null)
    })

    .post('/settings/notifications', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), follows: onOff, replies: onOff, mentions: onOff, reactions: onOff }))
      const { csrf: _csrf, ...values } = form
      return formOutcome('/settings', () => setNotifyPreferences(db, viewer.user.id, values), () => null)
    })
}