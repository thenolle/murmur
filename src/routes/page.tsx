/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { Avatar } from '../components/Avatar.tsx'
import { brand } from '../shared/brand.ts'
import type { loader } from './page.server.ts'

export default function HomePage(props: PageProps<ParamsOf<'/'>, LoaderData<typeof loader>>): Child {
  const { viewer, bird, avatar } = props.data
  return (
    <main class="m-shell">
      <section class="m-card m-stack">
        <h1>{brand.name}</h1>
        <p>{brand.tagline}</p>
        <p class="m-muted">{brand.lore}</p>
        {viewer === null ? (
          <a class="m-button" href="/auth/google/login">Sign in with Google</a>
        ) : (
          <form method="post" action="/auth/logout" class="m-stack">
            {avatar !== null ? <Avatar view={avatar} size={180} /> : null}
            {bird !== null ? (
              <p>
                You are {bird.name} (@{bird.handle}), a {bird.species}. {bird.temperament}, {bird.call} call, {bird.quirk}.
              </p>
            ) : null}
            <p class="m-muted">Signed in as {viewer.email} ({viewer.role})</p>
            <p>
              {bird !== null ? <a href={`/u/${bird.handle}`}>My profile</a> : null} · <a href="/wardrobe">Wardrobe</a> · <a href="/settings">Settings</a>
            </p>
            <input type="hidden" name="csrf" value={viewer.csrfToken} />
            <button class="m-button" type="submit">Sign out</button>
          </form>
        )}
      </section>
    </main>
  )
}