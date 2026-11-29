import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { NestError, addMember, addRule, createNest, deleteNest, joinNest, leaveNest, manageMember, removeRule, transferNest, updateNest } from './service.ts'

const codeOf = (error: unknown): string | null => (error instanceof NestError ? error.code : null)
const csrf = { csrf: v.string() }
const slug = v.string({ max: 40 })
const text = (max: number) => v.string({ max, trim: false })
const region = v.optional(v.string({ max: 40 }))

export function registerNestRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps
  const page = (value: string): string => `/n/${encodeURIComponent(value.toLowerCase())}`

  return app
    .post('/nests/create', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug, name: text(200), description: text(2000), visibility: v.string({ max: 20 }), region }))
      return formOutcome('/nests', () => page(createNest(db, viewer.user.id, { ...form, regionId: form.region || null })), codeOf)
    })

    .post('/nests/join', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug }))
      return formOutcome(page(form.slug), () => void joinNest(db, viewer.user.id, form.slug), codeOf)
    })

    .post('/nests/leave', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug }))
      return formOutcome(page(form.slug), () => leaveNest(db, viewer.user.id, form.slug), codeOf)
    })

    .post('/nests/member', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({
        ...csrf, slug, handle: v.string({ max: 40 }),
        action: v.oneOf(['add', 'approve', 'deny', 'kick', 'ban', 'unban', 'promote', 'demote'] as const)
      }))
      const back = `${page(form.slug)}/manage`
      return formOutcome(back, () => {
        if (form.action === 'add') addMember(db, viewer.user.id, form.slug, form.handle)
        else manageMember(db, viewer.user.id, form.slug, form.handle, form.action)
      }, codeOf)
    })

    .post('/nests/settings', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug, name: text(200), description: text(2000), visibility: v.string({ max: 20 }), region }))
      return formOutcome(`${page(form.slug)}/manage`, () => updateNest(db, viewer.user.id, form.slug, { ...form, regionId: form.region || null }), codeOf)
    })

    .post('/nests/rule', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug, title: text(300), body: text(1200), remove: v.optional(v.string({ max: 40 })) }))
      return formOutcome(`${page(form.slug)}/manage`, () => {
        if (form.remove) removeRule(db, viewer.user.id, form.slug, form.remove)
        else addRule(db, viewer.user.id, form.slug, form.title, form.body)
      }, codeOf)
    })

    .post('/nests/transfer', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug, handle: v.string({ max: 40 }) }))
      return formOutcome(`${page(form.slug)}/manage`, () => {
        transferNest(db, viewer.user.id, form.slug, form.handle)
        return page(form.slug)
      }, codeOf)
    })

    .post('/nests/delete', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, slug }))
      return formOutcome(`${page(form.slug)}/manage`, () => {
        deleteNest(db, viewer.user.id, form.slug)
        return '/nests'
      }, codeOf)
    })
}