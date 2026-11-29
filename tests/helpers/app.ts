import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '@gambrel/core'
import type { App } from '@gambrel/core'
import { registerMediaRoutes } from '../../src/media/routes.ts'
import { pkceChallenge } from '../../src/auth/google.ts'
import type { Fetcher } from '../../src/auth/google.ts'
import { registerAuthRoutes } from '../../src/auth/routes.ts'
import { registerBirdRoutes } from '../../src/birds/routes.ts'
import { registerSpeciesRoutes } from '../../src/species/routes.ts'
import { createLogger } from '../../src/runtime/log.ts'
import { createKeys } from '../../src/security/crypto.ts'
import { installSecurity } from '../../src/security/pipeline.ts'
import { config, fakeIdToken, validClaims } from './auth.ts'
import { seededDb } from './db.ts'
import { registerAvatarRoutes } from '../../src/avatars/routes.ts'
import { createArtStore } from '../../src/art/scan.ts'
import { registerSocialRoutes } from '../../src/social/routes.ts'
import { registerPostRoutes } from '../../src/posts/routes.ts'
import { createMediaWorker } from '../../src/media/service.ts'
import { registerNotificationRoutes } from '../../src/notifications/routes.ts'
import { registerEventRoutes } from '../../src/events/routes.ts'
import { registerListRoutes } from '../../src/lists/routes.ts'
import { registerMessageRoutes } from '../../src/messages/routes.ts'
import { registerStoryRoutes } from '../../src/stories/routes.ts'
import { registerNestRoutes } from '../../src/nests/routes.ts'
import { registerRegionRoutes } from '../../src/regions/routes.ts'
import { registerEconomyRoutes } from '../../src/economy/routes.ts'
import { registerWorldRoutes } from '../../src/world/routes.ts'
import { registerMinigameRoutes } from '../../src/minigames/routes.ts'
import { registerModerationRoutes } from '../../src/moderation/routes.ts'
import { registerPushRoutes } from '../../src/push/routes.ts'
import { registerRealtimeRoutes } from '../../src/realtime/routes.ts'

export const origin = 'http://localhost:3000'

export function createTestApp() {
  const db = seededDb()
  const keys = createKeys(config.auth.secret, config.auth.identitySecret)
  const log = createLogger('error', true)
  const state = { nonce: '', challenge: '' }
  const fetchImpl: Fetcher = async (_input, init) => {
    const body = new URLSearchParams(String(init?.body))
    if (pkceChallenge(body.get('code_verifier') ?? '') !== state.challenge) return new Response('bad', { status: 400 })
    return Response.json({ id_token: fakeIdToken(validClaims({ nonce: state.nonce })) })
  }
  const app = createApp()
  installSecurity(app, { config, log, db, keys })
  registerAuthRoutes(app, { config, log, db, keys, fetch: fetchImpl })
  registerBirdRoutes(app, { db })
  registerSpeciesRoutes(app, { db })
  registerAvatarRoutes(app, { db, art: createArtStore('no-such-art-dir', null, () => {}) })
  const mediaDir = mkdtempSync(join(tmpdir(), 'murmur-media-'))
  const media = createMediaWorker(db, mediaDir, log)
  registerSocialRoutes(app, { db, mediaDir })
  registerPostRoutes(app, { db, mediaDir })
  registerMediaRoutes(app, { db, dir: mediaDir, worker: media })
  registerNotificationRoutes(app, { db })
  registerEventRoutes(app, { db })
  registerListRoutes(app, { db })
  registerMessageRoutes(app, { db, mediaDir })
  registerStoryRoutes(app, { db, mediaDir })
  registerNestRoutes(app, { db })
  registerRegionRoutes(app, { db })
  registerEconomyRoutes(app, { db })
  registerWorldRoutes(app, { db })
  registerMinigameRoutes(app, { db })
  registerModerationRoutes(app, { db, mediaDir })
  registerPushRoutes(app, {
    db,
    vapid: { publicKey: 'test-public-key', privateKey: 'test-private-key', subject: 'mailto:test@example.com' },
    clientDir: mediaDir
  })
  registerRealtimeRoutes(app, { db })
  return { app, db, state, media, mediaDir }
}

function cookieFrom(response: Response, name: string): string {
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`))?.split(';')[0] ?? ''
}

export async function signIn(app: App, state: { nonce: string; challenge: string }): Promise<{ cookie: string; csrf: string }> {
  const login = await app.fetch(new Request(`${origin}/auth/google/login`))
  const url = new URL(login.headers.get('location') ?? '')
  state.nonce = url.searchParams.get('nonce') ?? ''
  state.challenge = url.searchParams.get('code_challenge') ?? ''
  const callback = await app.fetch(
    new Request(`${origin}/auth/google/callback?code=abc&state=${url.searchParams.get('state') ?? ''}`, {
      headers: { cookie: cookieFrom(login, 'murmur_oauth') }
    })
  )
  const cookie = cookieFrom(callback, 'murmur_session')
  const session = await app.fetch(new Request(`${origin}/api/auth/session`, { headers: { cookie } }))
  const body = (await session.json()) as { csrfToken: string }
  return { cookie, csrf: body.csrfToken }
}

export async function hatch(app: App, session: { cookie: string; csrf: string }): Promise<void> {
  const list = (await (await app.fetch(new Request(`${origin}/api/species`))).json()) as { species: { id: string }[] }
  await app.fetch(
    new Request(`${origin}/welcome/hatch`, {
      method: 'POST',
      headers: { cookie: session.cookie, origin },
      body: new URLSearchParams({ csrf: session.csrf, species: list.species[0]?.id ?? '', pick: 'Pip', custom: '', handle: 'nolly' })
    })
  )
}