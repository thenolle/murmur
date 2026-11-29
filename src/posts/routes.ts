import type { App } from '@gambrel/core'
import { redirectTo, safeReturnTo } from '../auth/http.ts'
import { requireViewer } from '../auth/viewer.ts'
import type { Db } from '../db/database.ts'
import { removeMedia } from '../media/store.ts'
import { v } from '../runtime/validate.ts'
import { readForm } from '../security/body.ts'
import { bookmark, perch, repost, unbookmark, unperch, unrepost, vote } from './actions.ts'
import { createPost, deletePost, editPost } from './create.ts'
import { PostError } from './errors.ts'

const base = { csrf: v.string(), back: v.optional(v.string({ max: 200 })) }
const withId = v.object({ ...base, id: v.string({ max: 40 }) })
const visibility = v.string({ max: 20 })
const opt = v.optional(v.string({ max: 40 }))

function outcome(back: string, run: () => string | void): Response {
  try {
    const target = run()
    return redirectTo(typeof target === 'string' ? target : back, [], 303)
  } catch (error) {
    if (!(error instanceof PostError)) throw error
    return redirectTo(`${back}${back.includes('?') ? '&' : '?'}error=${error.code}`, [], 303)
  }
}

const backTo = (value: string | undefined, fallback: string): string => (value ? safeReturnTo(value) : fallback)

export function registerPostRoutes(app: App, deps: { readonly db: Db; readonly mediaDir: string }): App {
  const { db, mediaDir } = deps

  app.post('/posts/create', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(
      context.request,
      v.object({
        ...base,
        kind: v.oneOf(['chirp', 'poll'] as const),
        body: v.string({ max: 2000, trim: false }),
        visibility,
        parent: v.optional(v.string({ max: 40 })),
        quote: v.optional(v.string({ max: 40 })),
        nest: opt,
        sensitive: v.optional(v.string({ max: 3 })),
        options: v.optional(v.string({ max: 600, trim: false })),
        minutes: v.optional(v.string({ max: 6 })),
        multiple: v.optional(v.string({ max: 3 })),
        m0: opt, m1: opt, m2: opt, m3: opt, m4: opt, m5: opt, m6: opt, m7: opt, m8: opt, m9: opt
      })
    )
    const fallback = form.back ? safeReturnTo(form.back) : '/'
    return outcome(fallback, () => {
      const id = createPost(db, viewer.user.id, {
        kind: form.kind,
        body: form.body,
        title: null,
        visibility: form.visibility,
        parentId: form.parent || null,
        quoteOfId: form.quote || null,
        sensitive: form.sensitive === 'on',
        poll: form.kind === 'poll' ? { options: (form.options ?? '').split('\n'), minutes: Number(form.minutes ?? ''), multiple: form.multiple === 'on' } : null,
        mediaIds: [form.m0, form.m1, form.m2, form.m3, form.m4, form.m5, form.m6, form.m7, form.m8, form.m9].filter((id): id is string => !!id),
        nestId: form.nest || null
      })
      return form.back ? undefined : `/p/${id}`
    })
  })

  app.post('/posts/article', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, title: v.string({ max: 400, trim: false }), body: v.string({ max: 40_000, trim: false }), visibility }))
    return outcome('/write', () =>
      `/p/${createPost(db, viewer.user.id, { kind: 'article', body: form.body, title: form.title, visibility: form.visibility, parentId: null, quoteOfId: null, sensitive: false, poll: null, mediaIds: [] })}`
    )
  })

  app.post('/posts/edit', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }), body: v.string({ max: 40_000, trim: false }) }))
    return outcome(`/p/${form.id}`, () => editPost(db, viewer.user.id, form.id, form.body))
  })

  const onPost = (path: string, run: (userId: string, postId: string) => void, fallback: (id: string) => string = (id) => `/p/${id}`) =>
    app.post(path, async (context) => {
      const viewer = requireViewer(context.request)
      const form = await readForm(context.request, withId)
      return outcome(backTo(form.back, fallback(form.id)), () => run(viewer.user.id, form.id))
    })

  onPost('/posts/perch', (user, id) => perch(db, user, id))
  onPost('/posts/unperch', (user, id) => unperch(db, user, id))
  onPost('/posts/repost', (user, id) => repost(db, user, id))
  onPost('/posts/unrepost', (user, id) => unrepost(db, user, id))
  onPost('/posts/bookmark', (user, id) => bookmark(db, user, id))
  onPost('/posts/unbookmark', (user, id) => unbookmark(db, user, id))
  app.post('/posts/delete', async (context) => {
    const viewer = requireViewer(context.request)
    const form = await readForm(context.request, withId)
    try {
      await removeMedia(mediaDir, deletePost(db, viewer.user.id, form.id))
      return redirectTo('/', [], 303)
    } catch (error) {
      if (!(error instanceof PostError)) throw error
      return redirectTo(`/p/${form.id}?error=${error.code}`, [], 303)
    }
  })

  app.post('/posts/vote', async (context) => {
    const viewer = requireViewer(context.request)
    const choice = v.optional(v.string({ max: 40 }))
    const form = await readForm(context.request, v.object({ ...base, id: v.string({ max: 40 }), opt0: choice, opt1: choice, opt2: choice, opt3: choice }))
    const options = [form.opt0, form.opt1, form.opt2, form.opt3].filter((option): option is string => !!option)
    return outcome(backTo(form.back, `/p/${form.id}`), () => vote(db, viewer.user.id, form.id, options))
  })

  return app
}