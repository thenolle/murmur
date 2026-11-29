import { buildApp, loadConfig } from '@gambrel/compiler'
import { copyAssets } from './assets.ts'

const root = process.cwd()
const result = await buildApp({ root, config: await loadConfig(root), mode: 'production' })
await copyAssets()
console.log(`Built ${result.outputs.length} files`)