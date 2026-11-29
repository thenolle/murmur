import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { ListError, addMember, createList, deleteList, removeMember, updateList } from './lists.ts'

const codeOf = (error: unknown): string | null => (error instanceof ListError ? error.code : null)
const fields = { name: v.string({ max: 200, trim: false }), description: v.string({ max: 600, trim: false }), visibility: v.string({ max: 20 }) }

export function registerListRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/lists/create', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), ...fields }))
      return formOutcome('/lists', () => `/lists/${createList(db, viewer.user.id, form)}`, codeOf)
    })

    .post('/lists/update', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 40 }), ...fields }))
      return formOutcome(`/lists/${form.id}`, () => updateList(db, viewer.user.id, form.id, form), codeOf)
    })

    .post('/lists/delete', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 40 }) }))
      return formOutcome(`/lists/${form.id}`, () => {
        deleteList(db, viewer.user.id, form.id)
        return '/lists'
      }, codeOf)
    })

    .post('/lists/add', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 40 }), handle: v.string({ max: 40 }) }))
      return formOutcome(`/lists/${form.id}`, () => addMember(db, viewer.user.id, form.id, form.handle), codeOf)
    })

    .post('/lists/remove', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 40 }), handle: v.string({ max: 40 }) }))
      return formOutcome(`/lists/${form.id}`, () => removeMember(db, viewer.user.id, form.id, form.handle), codeOf)
    })
}