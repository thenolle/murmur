import { hydrateRoutes } from '@gambrel/browser'
import { components, routes } from '../.gambrel/manifest.client.ts'

hydrateRoutes({ routes, components })