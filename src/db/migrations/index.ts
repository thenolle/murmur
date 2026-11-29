import type { Migration } from '../migrator.ts'
import { identity } from './m0001_identity.ts'
import { economy } from './m0002_economy.ts'
import { graph } from './m0003_graph.ts'
import { content } from './m0004_content.ts'
import { stories } from './m0005_stories.ts'
import { world } from './m0006_world.ts'
import { messaging } from './m0007_messaging.ts'
import { moderation } from './m0008_moderation.ts'
import { search } from './m0009_search.ts'
import { meta } from './m0010_meta.ts'
import { stats } from './m0011_stats.ts'
import { lists } from './m0012_lists.ts'

export const migrations: readonly Migration[] = [
  identity,
  economy,
  graph,
  content,
  stories,
  world,
  messaging,
  moderation,
  search,
  meta,
  stats,
  lists
]