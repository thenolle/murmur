import type { App } from '@gambrel/core'
import { join } from 'node:path'
import { redirectTo } from '../auth/http.ts'
import { requireViewer, viewerOf } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { AppError } from '../runtime/errors.ts'
import { v } from '../runtime/validate.ts'
import { readCapped, readForm } from '../security/body.ts'
import { RateLimiter, enforce } from '../security/ratelimit.ts'
import { canView, variantOf } from './query.ts'
import { MediaError, acceptUpload, deleteMedia, setAlt } from './service.ts'
import type { MediaWorker } from './service.ts'
import { mediaLimits } from './sniff.ts'
import { fileResponse, validMediaId } from './store.ts'

const uploadLimit = new RateLimiter(12, 60_000)

async function outcome(run: () => Promise<void> | void): Promise<Response> {
  try {
    await run()
    return redirectTo('/media', [], 303)
  } catch (error) {
    if (!(error instanceof MediaError)) throw error
    return redirectTo(`/media?error=${error.code}`, [], 303)
  }
}

export function registerMediaRoutes(app: App, deps: { readonly db: Db; readonly dir: string; readonly worker: MediaWorker }): App {
  const { db, dir, worker } = deps

  return app
    .post('/media/upload', async (context) => {
      const viewer = requireViewer(context.request)
      enforce(uploadLimit, viewer.user.id)
      const type = context.request.headers.get('content-type') ?? ''
      if (!type.toLowerCase().startsWith('multipart/form-data')) throw new AppError('unsupported_media_type', 'Expected a file upload')
      const bytes = await readCapped(context.request, mediaLimits.video + 1_048_576)
      const form = await new Request(context.request.url, { method: 'POST', headers: { 'content-type': type }, body: bytes as Uint8Array<ArrayBuffer> }).formData()
      const file = form.get('file')
      const alt = form.get('alt')
      return outcome(async () => {
        if (!(file instanceof File)) throw new MediaError('no_file')
        await acceptUpload(db, dir, worker, viewer.user.id, file, typeof alt === 'string' ? alt : '')
      })
    })

    .post('/media/alt', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 40 }), alt: v.string({ max: 1000, trim: false }) }))
      return outcome(() => setAlt(db, viewer.user.id, form.id, form.alt))
    })

    .post('/media/delete', async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, v.object({ csrf: v.string(), id: v.string({ max: 40 }) }))
      return outcome(() => deleteMedia(db, dir, viewer.user.id, form.id))
    })

    .get('/media/:id/:variant', (context) => {
      const { id, variant: name } = context.params
      if (!validMediaId(id) || !canView(db, viewerOf(context.request)?.user.id ?? null, id)) throw new AppError('not_found', 'No such media')
      const found = variantOf(db, id, name)
      if (!found) throw new AppError('not_found', 'No such media')
      return fileResponse(Bun.file(join(dir, found.key, found.variant.file)), found.variant.mime, context.request.headers.get('range'))
    })
}