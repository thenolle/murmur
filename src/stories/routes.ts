import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { removeMedia } from '../media/store.ts'
import { MessageError } from '../messages/errors.ts'
import { replyToStory } from '../messages/story.ts'
import { formOutcome, formOutcomeAsync } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { StoryError, createHighlight, createStory, deleteHighlight, deleteStory, reactToStory } from './service.ts'

const codeOf = (error: unknown): string | null => (error instanceof StoryError || error instanceof MessageError ? error.code : null)
const csrf = { csrf: v.string() }
const opt = v.optional(v.string({ max: 40 }))
const safeBack = (value: string | undefined, fallback: string): string => (value && /^\/[^/\\]/.test(value) ? value : fallback)

export function registerStoryRoutes(app: App, deps: { readonly db: Db; readonly mediaDir: string }): App {
  const { db, mediaDir } = deps

  return app
    .post('/stories/create', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({
        ...csrf, text: v.string({ max: 1200, trim: false }), background: v.string({ max: 20 }), audience: v.string({ max: 20 }), media: opt
      }))
      return formOutcome('/stories/new', () => {
        createStory(db, viewer.user.id, { text: form.text, background: form.background, audience: form.audience, mediaId: form.media || null })
        return '/'
      }, codeOf)
    })

    .post('/stories/delete', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id: v.string({ max: 40 }) }))
      return formOutcomeAsync('/stories/archive', async () => {
        await removeMedia(mediaDir, deleteStory(db, viewer.user.id, form.id))
      }, codeOf)
    })

    .post('/stories/react', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id: v.string({ max: 40 }), reaction: v.string({ max: 20 }), back: v.optional(v.string({ max: 200 })) }))
      return formOutcome(safeBack(form.back, '/'), () => reactToStory(db, viewer.user.id, form.id, form.reaction), codeOf)
    })

    .post('/stories/reply', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id: v.string({ max: 40 }), body: v.string({ max: 6000, trim: false }), back: v.optional(v.string({ max: 200 })) }))
      const back = safeBack(form.back, '/')
      return formOutcome(back, () => {
        replyToStory(db, viewer.user.id, form.id, form.body)
        return `${back}${back.includes('?') ? '&' : '?'}sent=1`
      }, codeOf)
    })

    .post('/stories/highlight', async (context) => {
      const viewer = requireViewer(context.request)
      const shape = { ...csrf, title: v.string({ max: 200, trim: false }), s0: opt, s1: opt, s2: opt, s3: opt, s4: opt, s5: opt, s6: opt, s7: opt, s8: opt, s9: opt, s10: opt, s11: opt }
      const form = await readForm(context.request, v.object(shape))
      const ids = [form.s0, form.s1, form.s2, form.s3, form.s4, form.s5, form.s6, form.s7, form.s8, form.s9, form.s10, form.s11].filter((id): id is string => !!id)
      return formOutcome('/stories/archive', () => `/highlights/${createHighlight(db, viewer.user.id, form.title, ids)}`, codeOf)
    })

    .post('/highlights/delete', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id: v.string({ max: 40 }) }))
      return formOutcome('/stories/archive', () => deleteHighlight(db, viewer.user.id, form.id), codeOf)
    })
}