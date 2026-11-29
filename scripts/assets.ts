const clientDir = 'dist/client'

export async function copyAssets(): Promise<void> {
  const gambrelCss = Bun.fileURLToPath(import.meta.resolve('@gambrel/components/styles.css'))
  await Bun.write(`${clientDir}/gambrel.css`, Bun.file(gambrelCss))
  await Bun.write(`${clientDir}/murmur.css`, Bun.file('public/murmur.css'))
}