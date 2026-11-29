import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { removeMedia } from '../media/store.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { MessageError } from './errors.ts'
import {
  addToGroup, createGroup, deleteMessage, editMessage, leaveConversation, muteConversation, react,
  removeFromGroup, respondToRequest, sendMessage, startDm
} from './service.ts'
import { formOutcomeAsync } from '../runtime/forms.ts'

const codeOf = (error: unknown): string | null => (error instanceof MessageError ? error.code : null)
const base = { csrf: v.string() }
const withId = v.object({ ...base, id: v.string({ max: 40 }) })
const withHandle = v.object({ ...base, id: v.string({ max: 40 }), handle: v.string({ max: 40 }) })

export function registerMessageRoutes(app: App, deps: { readonly db: Db; readonly mediaDir: string }): App {
  const { db, mediaDir } = deps
  const thread = (id: string): string => `/messages/${id}`

  const onConversation = (path: string, run: (userId: string, id: string) => string | void) =>
    app.post(path, async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, withId)
      return formOutcome(thread(form.id), () => run(viewer.user.id, form.id), codeOf)
    })

  app.post('/messages/start', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, handle: v.string({ max: 40 }) }))
    return formOutcome('/messages', () => thread(startDm(db, viewer.user.id, form.handle)), codeOf)
  })

  app.post('/messages/group', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, title: v.string({ max: 200, trim: false }), handles: v.string({ max: 1500 }) }))
    return formOutcome('/messages', () => thread(createGroup(db, viewer.user.id, form.title, form.handles.split(/[\s,]+/).filter(Boolean))), codeOf)
  })

  app.post('/messages/send', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(
      context.request,
      v.object({ ...base, id: v.string({ max: 40 }), body: v.string({ max: 6000, trim: false }), reply: v.optional(v.string({ max: 40 })), media: v.optional(v.string({ max: 40 })) })
    )
    return formOutcome(thread(form.id), () => {
      sendMessage(db, viewer.user.id, form.id, { body: form.body, mediaId: form.media || null, replyToId: form.reply || null })
    }, codeOf)
  })

  app.post('/messages/edit', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }), conversation: v.string({ max: 40 }), body: v.string({ max: 6000, trim: false }) }))
    return formOutcome(thread(form.conversation), () => editMessage(db, viewer.user.id, form.id, form.body), codeOf)
  })

  app.post('/messages/delete', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }), conversation: v.string({ max: 40 }) }))
    return formOutcomeAsync(thread(form.conversation), async () => {
      await removeMedia(mediaDir, deleteMessage(db, viewer.user.id, form.id))
    })
  })

  app.post('/messages/react', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }), conversation: v.string({ max: 40 }), reaction: v.string({ max: 20 }) }))
    return formOutcome(thread(form.conversation), () => react(db, viewer.user.id, form.id, form.reaction), codeOf)
  })

  onConversation('/messages/accept', (user, id) => respondToRequest(db, user, id, true))
  onConversation('/messages/decline', (user, id) => {
    respondToRequest(db, user, id, false)
    return '/messages'
  })
  onConversation('/messages/leave', (user, id) => {
    leaveConversation(db, user, id)
    return '/messages'
  })

  app.post('/messages/mute', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }), length: v.oneOf(['8h', 'forever', 'off'] as const) }))
    const until = form.length === 'off' ? null : form.length === 'forever' ? Number.MAX_SAFE_INTEGER : Date.now() + 8 * 3_600_000
    return formOutcome(thread(form.id), () => muteConversation(db, viewer.user.id, form.id, until), codeOf)
  })

  app.post('/messages/add', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, withHandle)
    return formOutcome(thread(form.id), () => addToGroup(db, viewer.user.id, form.id, form.handle), codeOf)
  })

  app.post('/messages/remove', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, withHandle)
    return formOutcome(thread(form.id), () => removeFromGroup(db, viewer.user.id, form.id, form.handle), codeOf)
  })

  return app
}