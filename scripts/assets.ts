import { readdir } from 'node:fs/promises'

const clientDir = 'dist/client'

export async function copyAssets(): Promise<void> {
  const gambrelCss = Bun.fileURLToPath(import.meta.resolve('@gambrel/components/styles.css'))
  await Bun.write(`${clientDir}/gambrel.css`, Bun.file(gambrelCss))
  for (const name of await readdir('public')) await Bun.write(`${clientDir}/${name}`, Bun.file(`public/${name}`))
}