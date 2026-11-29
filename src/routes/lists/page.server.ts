import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { myLists } from '../../lists/lists.ts'
import type { ListSummary } from '../../lists/lists.ts'
import { services } from '../../runtime/services.ts'
import { listMessage } from '../../lists/messages.ts'

export const beforeLoad = signedIn

type ListsData = { csrfToken: string; error: string | null; lists: ListSummary[] }

export const loader: Loader<ParamsOf<'/lists'>, ListsData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Flists')
  return { csrfToken: viewer.csrfToken, error: listMessage(ctx.context.url.searchParams.get('error')), lists: myLists(services().db, viewer.user.id) }
}