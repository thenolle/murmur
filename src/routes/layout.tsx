/** @jsxImportSource @gambrel/view */
import type { LayoutProps, LoaderData, RouteParams } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { Shell } from '../components/Shell.tsx'
import { brand } from '../shared/brand.ts'
import type { loader } from './layout.server.ts'

export default function RootLayout(props: LayoutProps<RouteParams, LoaderData<typeof loader>>): Child {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="color-scheme" content="light dark" />
        <title>{brand.name}</title>
        <link rel="stylesheet" href="/assets/gambrel.css" />
        <link rel="stylesheet" href="/assets/murmur.css" />
      </head>
      <body>
        <Shell path={props.data.path} handle={props.data.handle} signedIn={props.data.signedIn} unread={props.data.unread} messages={props.data.messages}>{props.children}</Shell>
      </body>
    </html>
  )
}