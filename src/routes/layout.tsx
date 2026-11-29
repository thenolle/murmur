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
        <meta name="theme-color" content="#ffffff" />
        <title>{brand.name}</title>
        <link rel="manifest" href="/assets/manifest.webmanifest" />
        <link rel="icon" href="/assets/icon.svg" type="image/svg+xml" />
        <link rel="stylesheet" href="/assets/gambrel.css" />
        <link rel="stylesheet" href="/assets/murmur.css" />
      </head>
      <body data-live={props.data.signedIn ? '1' : '0'}>
        <Shell path={props.data.path} handle={props.data.handle} signedIn={props.data.signedIn} unread={props.data.unread} messages={props.data.messages}>{props.children}</Shell>
        <script src="/assets/app.js" defer></script>
      </body>
    </html>
  )
}