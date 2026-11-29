import { generateRoutes } from '@gambrel/compiler'

const { written } = await generateRoutes({ root: process.cwd() })
console.log(written.length > 0 ? `Updated: ${written.join(', ')}` : 'Routes unchanged')