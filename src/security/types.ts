import type { Context } from '@gambrel/core'

export type Next = () => Promise<Response>
export type Middleware = (context: Context, next: Next) => Promise<Response>