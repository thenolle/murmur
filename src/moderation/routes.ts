import type { App } from '@gambrel/core'
import { hasRole, requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { removeMedia } from '../media/store.ts'
import { AppError } from '../runtime/errors.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { handleReport, restoreAction, sanction, setRole } from './actions.ts'
import { createAppeal, resolveAppeal } from './appeals.ts'
import { removeBlocked } from './blocklist.ts'
import { ModerationError } from './errors.ts'
import { addRule, deleteRule, setRuleEnabled } from './filters.ts'
import { createReport } from './reports.ts'

const codeOf = (error: unknown): string | null => (error instanceof ModerationError ? error.code : null)
const csrf = { csrf: v.string() }
const id = v.string({ max: 40 })
const reason = v.string({ max: 400, trim: false })
const amount = v.optional(v.string({ max: 4 }))
const safe = (value: string | undefined, fallback: string): string => (value && /^\/[^/\\]/.test(value) ? value : fallback)
const num = (value: string | undefined): number => (value === undefined || value === '' ? 0 : Number(value))

export function registerModerationRoutes(app: App, deps: { readonly db: Db; readonly mediaDir: string }): App {
  const { db, mediaDir } = deps
  const staff = (request: Request) => {
    const viewer = requireViewer(request)
    if (!hasRole(viewer, 'moderator')) throw new AppError('forbidden', 'Moderators only')
    return { id: viewer.user.id, role: viewer.user.role }
  }
  const userIdOf = (handle: string): string => {
    const found = db.get<{ id: string }>('SELECT user_id AS id FROM profiles WHERE handle = ?', handle.trim().toLowerCase())
    if (!found) throw new ModerationError('not_found')
    return found.id
  }

  return app
    .post('/reports/create', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, type: v.string({ max: 20 }), id: v.string({ max: 60 }), reason: v.string({ max: 20 }), details: v.optional(v.string({ max: 800, trim: false })) }))
      return formOutcome(`/report?type=${form.type}&id=${encodeURIComponent(form.id)}`, () => {
        createReport(db, viewer.user.id, form.type, form.id, form.reason, form.details ?? '')
        return '/report?sent=1'
      }, codeOf)
    })

    .post('/appeals/create', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, action: id, body: v.string({ max: 1500, trim: false }) }))
      return formOutcome('/appeals', () => void createAppeal(db, viewer.user.id, form.action, form.body), codeOf)
    })

    .post('/mod/report', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, type: v.string({ max: 20 }), id: v.string({ max: 60 }), action: v.string({ max: 30 }), amount, reason }))
      return formOutcome('/mod', () => {
        const gone = handleReport(db, actor, form.type, form.id, { action: form.action, amount: num(form.amount), reason: form.reason })
        void removeMedia(mediaDir, gone)
      }, codeOf)
    })

    .post('/mod/blocklist/remove', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, phash: v.string({ max: 16 }) }))
      return formOutcome('/mod/filters', () => removeBlocked(db, actor, form.phash), codeOf)
    })

    .post('/mod/user', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, handle: v.string({ max: 40 }), action: v.string({ max: 30 }), amount, reason }))
      return formOutcome(`/mod/u/${form.handle}`, () => void sanction(db, actor, userIdOf(form.handle), { action: form.action, amount: num(form.amount), reason: form.reason }), codeOf)
    })

    .post('/mod/restore', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id, back: v.optional(v.string({ max: 100 })) }))
      return formOutcome(safe(form.back, '/mod'), () => restoreAction(db, actor, form.id), codeOf)
    })

    .post('/mod/appeal', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id, decision: v.oneOf(['overturn', 'uphold'] as const), resolution: v.optional(v.string({ max: 800, trim: false })) }))
      return formOutcome('/mod', () => resolveAppeal(db, actor, form.id, form.decision === 'overturn', form.resolution ?? ''), codeOf)
    })

    .post('/mod/role', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, handle: v.string({ max: 40 }), role: v.oneOf(['user', 'moderator'] as const) }))
      return formOutcome(`/mod/u/${form.handle}`, () => setRole(db, actor, userIdOf(form.handle), form.role), codeOf)
    })

    .post('/mod/filter/add', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({
        ...csrf, kind: v.oneOf(['word', 'link', 'domain'] as const), pattern: v.string({ max: 120 }),
        action: v.oneOf(['block', 'flag', 'limit'] as const), severity: v.string({ max: 2 }), scope: v.oneOf(['all', 'posts', 'messages'] as const)
      }))
      return formOutcome('/mod/filters', () => void addRule(db, actor, { ...form, severity: Number(form.severity) }), codeOf)
    })

    .post('/mod/filter/toggle', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id, enabled: v.oneOf(['1', '0'] as const) }))
      return formOutcome('/mod/filters', () => setRuleEnabled(db, actor, form.id, form.enabled === '1'), codeOf)
    })

    .post('/mod/filter/delete', async (context) => {
      const actor = staff(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id }))
      return formOutcome('/mod/filters', () => deleteRule(db, actor, form.id), codeOf)
    })
}