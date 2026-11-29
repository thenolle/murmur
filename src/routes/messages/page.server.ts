import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { messageText } from '../../messages/errors.ts'
import { inbox } from '../../messages/query.ts'
import type { ConversationItem } from '../../messages/query.ts'
import { services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type MessagesData = { csrfToken: string; error: string | null; chats: ConversationItem[]; requests: ConversationItem[] }

export const loader: Loader<ParamsOf<'/messages'>, MessagesData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fmessages')
  return { csrfToken: viewer.csrfToken, error: messageText(ctx.context.url.searchParams.get('error')), ...inbox(services().db, viewer.user.id) }
}