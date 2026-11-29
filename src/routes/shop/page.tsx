/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function ShopPage(props: PageProps<ParamsOf<'/shop'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const buy = (item: string, label: string, disabled: boolean): Child => (
    <form method="post" action="/shop/buy">
      <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="item" value={item} />
      <button class="m-button" type="submit" disabled={disabled}>{label}</button>
    </form>
  )
  return (
    <main class="m-shell m-stack">
      <h1>Shop</h1>
      <p><a href="/wallet">{d.balance} feathers</a> · <a href="/wardrobe">Wardrobe</a></p>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      {d.items.length === 0 ? <p class="m-card m-muted">Nothing for sale right now.</p> : null}
      <div class="m-stack">
        {d.items.map((item) => (
          <article class="m-card m-stack">
            {item.art !== null ? <img src={item.art} alt="" width="96" height="96" loading="lazy" /> : null}
            <strong>{item.name}</strong>
            <span class="m-muted">{item.slot} · {item.rarity} · {item.price} feathers{item.stock !== null ? ` · ${item.stock} left` : ''}</span>
            {item.owned ? <span class="m-muted">Owned</span> : buy(item.id, 'Buy', item.price > d.balance || item.stock === 0)}
          </article>
        ))}
      </div>

      {d.rebirth.price > 0 ? (
        <section class="m-card m-stack">
          <h2>Rebirth</h2>
          <p>Hatch as a brand-new individual of your species. You keep your handle, name, posts and wardrobe. Rebirths so far: {d.rebirth.count}.</p>
          <progress max={d.rebirth.price} value={Math.min(d.balance, d.rebirth.price)}>{d.balance}/{d.rebirth.price}</progress>
          <p class="m-muted">{d.balance} / {d.rebirth.price} feathers. Each rebirth costs more than the last.</p>
          {buy('shop-rebirth', `Rebirth for ${d.rebirth.price} feathers`, d.rebirth.price > d.balance)}
        </section>
      ) : null}
    </main>
  )
}