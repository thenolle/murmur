import type { App } from '@gambrel/core'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { EventError, cancelEvent, checkIn, createEvent, leaveEvent, rsvp } from './service.ts'

const codeOf = (error: unknown): string | null => (error instanceof EventError ? error.code : null)
const when = (value: string): number => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? Date.parse(`${value}:00Z`) : Number.NaN)
const text = (value: string | undefined): string => value ?? ''
const id = v.string({ max: 40 })

export function registerEventRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps
  const act = async <T extends Record<string, ReturnType<typeof v.string>> = {}>(request: Request, extra: T = {} as T) => {
    const viewer = requireViewer(request)
    const form = await readForm(request, v.object({ csrf: v.string(), id, ...extra }))
    return { viewer, form, back: `/events/${form.id}` }
  }

  return app
    .post('/events/create', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({
        csrf: v.string(), title: v.string({ max: 200 }), description: v.optional(v.string({ max: 1500, trim: false })),
        start: v.string({ max: 20 }), end: v.string({ max: 20 }), region: v.optional(v.string({ max: 40 })), nest: v.optional(v.string({ max: 40 })),
        capacity: v.optional(v.string({ max: 6 })), kind: v.optional(v.string({ max: 20 })), feathers: v.optional(v.string({ max: 4 }))
      }))
      return formOutcome('/events', () => `/events/${createEvent(db, { id: viewer.user.id, role: viewer.user.role }, {
        title: form.title, description: text(form.description), startsAt: when(form.start), endsAt: when(form.end),
        regionId: text(form.region) === '' ? null : text(form.region), nestSlug: text(form.nest) === '' ? null : text(form.nest),
        capacity: text(form.capacity) === '' ? null : Number(form.capacity), kind: text(form.kind) === '' ? 'community' : text(form.kind),
        feathers: text(form.feathers) === '' ? 0 : Number(form.feathers)
      })}`, codeOf)
    })

    .post('/events/rsvp', async (context) => {
      const { viewer, form, back } = await act(context.request, { status: v.oneOf(['going', 'interested'] as const) })
      return formOutcome(back, () => void rsvp(db, viewer.user.id, form.id, form.status), codeOf)
    })

    .post('/events/leave', async (context) => {
      const { viewer, form, back } = await act(context.request)
      return formOutcome(back, () => leaveEvent(db, viewer.user.id, form.id), codeOf)
    })

    .post('/events/checkin', async (context) => {
      const { viewer, form, back } = await act(context.request)
      return formOutcome(back, () => void checkIn(db, viewer.user.id, form.id), codeOf)
    })

    .post('/events/cancel', async (context) => {
      const { viewer, form, back } = await act(context.request)
      return formOutcome(back, () => cancelEvent(db, { id: viewer.user.id, role: viewer.user.role }, form.id), codeOf)
    })
}