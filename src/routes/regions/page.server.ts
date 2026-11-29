import type { Context } from '@gambrel/core'
import type { Loader, ParamsOf } from '@gambrel/router'
import { listRegions } from '../../regions/query.ts'
import type { RegionSummary } from '../../regions/query.ts'
import { services } from '../../runtime/services.ts'

export const loader: Loader<ParamsOf<'/regions'>, { regions: RegionSummary[] }, Context> = () => ({ regions: listRegions(services().db) })