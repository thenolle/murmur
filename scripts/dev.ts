import { watch } from 'node:fs'
import { buildClient, loadConfig } from '@gambrel/compiler'
import { copyAssets } from './assets.ts'

const root = process.cwd()
const config = await loadConfig(root)

async function rebuild(): Promise<void> {
  try {
    await buildClient({ root, config, mode: 'development' })
    await copyAssets()
    console.log('client rebuilt')
  } catch (error) {
    console.error('client build failed', error)
  }
}

await rebuild()

let timer: ReturnType<typeof setTimeout> | undefined
watch('src', { recursive: true }, () => {
  clearTimeout(timer)
  timer = setTimeout(rebuild, 150)
})
watch('public', { recursive: true }, () => {
  clearTimeout(timer)
  timer = setTimeout(rebuild, 150)
})

const server = Bun.spawn(['bun', '--watch', 'src/server.ts'], {
  env: { ...Bun.env, NODE_ENV: 'development' },
  stdout: 'inherit',
  stderr: 'inherit'
})

process.on('SIGINT', () => {
  server.kill()
  process.exit(0)
})

await server.exited