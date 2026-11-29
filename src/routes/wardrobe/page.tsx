/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { Avatar } from '../../components/Avatar.tsx'
import type { loader } from './page.server.ts'

export default function WardrobePage(props: PageProps<ParamsOf<'/wardrobe'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>Wardrobe</h1>
        <Avatar view={d.avatar} size={220} />
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
        <a href="/">Back home</a>
      </section>
      <section class="m-card">
        <h2>Your items</h2>
        <ul class="m-grid">
          {d.items.map((item) => (
            <li class={`m-item m-rarity-${item.rarity}`}>
              {item.art !== null ? <img src={item.art} alt="" width="88" height="88" decoding="async" /> : null}
              <strong>{item.name}</strong>
              <span class="m-muted">{item.slot} · {item.rarity}</span>
              {item.equipped ? (
                <form method="post" action="/wardrobe/unequip">
                  <input type="hidden" name="csrf" value={d.csrfToken} />
                  <input type="hidden" name="slot" value={item.slot} />
                  <button class="m-button" type="submit">Take off</button>
                </form>
              ) : (
                <form method="post" action="/wardrobe/equip">
                  <input type="hidden" name="csrf" value={d.csrfToken} />
                  <input type="hidden" name="cosmeticId" value={item.id} />
                  <button class="m-button" type="submit">Wear</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}