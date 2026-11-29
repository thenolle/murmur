import type { Context } from '@gambrel/core'
import { redirect } from '@gambrel/router'
import type { Loader, ParamsOf } from '@gambrel/router'
import { signedIn } from '../../auth/guards.ts'
import { viewerOf } from '../../auth/viewer.ts'
import { ffmpegPath, ffprobePath } from '../../media/ffmpeg.ts'
import { library } from '../../media/query.ts'
import type { LibraryItem } from '../../media/query.ts'
import { mediaMessage } from '../../media/service.ts'
import { services } from '../../runtime/services.ts'

export const beforeLoad = signedIn

type MediaData = { csrfToken: string; error: string | null; available: boolean; items: LibraryItem[] }

export const loader: Loader<ParamsOf<'/media'>, MediaData, Context> = (ctx) => {
  const viewer = viewerOf(ctx.context.request)
  if (!viewer) return redirect('/auth/google/login?return_to=%2Fmedia')
  return {
    csrfToken: viewer.csrfToken,
    error: mediaMessage(ctx.context.url.searchParams.get('error')),
    available: ffmpegPath() !== null && ffprobePath() !== null,
    items: library(services().db, viewer.user.id)
  }
}