/** @jsxImportSource @gambrel/view */
import type { LayoutProps, RouteParams } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { brand } from '../shared/brand.ts'

export default function RootLayout(props: LayoutProps<RouteParams, null>): Child {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light dark" />
        <title>{brand.name}</title>
        <link rel="stylesheet" href="/assets/gambrel.css" />
        <link rel="stylesheet" href="/assets/murmur.css" />
      </head>
      <body>{props.children}</body>
    </html>
  )
}