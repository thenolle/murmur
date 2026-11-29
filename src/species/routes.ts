import type { App } from '@gambrel/core'
import { hasRole, requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'
import { formOutcome } from '../runtime/forms.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { ProposalError, resolveProposal, submitProposal, voteOnProposal, withdrawProposal } from './proposals.ts'
import type { ProposalInput } from './proposals.ts'

const codeOf = (error: unknown): string | null => (error instanceof ProposalError ? error.code : null)
const csrf = { csrf: v.string() }
const id = v.string({ max: 40 })
const safeBack = (value: string | undefined, fallback: string): string => (value && /^\/[^/\\]/.test(value) ? value : fallback)
const back = v.optional(v.string({ max: 200 }))

export function registerSpeciesRoutes(app: App, deps: { readonly db: Db }): App {
  const { db } = deps

  return app
    .post('/species/propose', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({
        ...csrf, species: id, kind: v.oneOf(['correction', 'name', 'translation'] as const),
        field: v.optional(v.string({ max: 20 })), value: v.optional(v.string({ max: 300 })), name: v.optional(v.string({ max: 80 })),
        locale: v.optional(v.string({ max: 10 })), commonName: v.optional(v.string({ max: 200 })), description: v.optional(v.string({ max: 1500, trim: false }))
      }))
      const input: ProposalInput =
        form.kind === 'correction' ? { kind: 'correction', field: form.field ?? '', value: form.value ?? '' }
        : form.kind === 'name' ? { kind: 'name', name: form.name ?? '' }
        : { kind: 'translation', locale: form.locale ?? '', commonName: form.commonName ?? '', description: form.description ?? '' }
      return formOutcome(`/species/${form.species}`, () => void submitProposal(db, viewer.user.id, form.species, input), codeOf)
    })

    .post('/proposals/vote', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id, value: v.oneOf(['1', '-1', '0'] as const), back }))
      return formOutcome(safeBack(form.back, '/proposals'), () => voteOnProposal(db, viewer.user.id, form.id, Number(form.value)), codeOf)
    })

    .post('/proposals/withdraw', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ ...csrf, id, back }))
      return formOutcome(safeBack(form.back, '/proposals'), () => withdrawProposal(db, viewer.user.id, form.id), codeOf)
    })

    .post('/proposals/resolve', async (context) => {
      const viewer = requireViewer(context.request)
      if (!hasRole(viewer, 'moderator')) throw new AppError('forbidden', 'Only moderators can decide suggestions')
      const form = await readForm(context.request, v.object({ ...csrf, id, decision: v.oneOf(['accept', 'reject'] as const), note: v.optional(v.string({ max: 600, trim: false })), back }))
      return formOutcome(safeBack(form.back, '/proposals'), () => resolveProposal(db, { id: viewer.user.id, role: viewer.user.role }, form.id, form.decision === 'accept', form.note ?? ''), codeOf)
    })
}