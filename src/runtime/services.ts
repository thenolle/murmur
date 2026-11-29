import type { createArtStore } from '../art/scan.ts'
import type { Db } from '../db/database.ts'
import type { MediaWorker } from '../media/service.ts'
import type { Keys } from '../security/crypto.ts'
import type { Config } from './config.ts'
import type { Logger } from './log.ts'

export type ArtStore = ReturnType<typeof createArtStore>
export type Manifest = ReturnType<ArtStore['get']>

export interface Services {
  readonly config: Config
  readonly log: Logger
  readonly db: Db
  readonly keys: Keys
  readonly art: ArtStore
  readonly media: MediaWorker
}

let current: Services | null = null

export function setServices(services: Services): void {
  current = services
}

export function services(): Services {
  if (!current) throw new Error('Services are not initialised')
  return current
}

export function manifest(): Manifest {
  return services().art.get()
}