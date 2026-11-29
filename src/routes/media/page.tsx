/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function MediaPage(props: PageProps<ParamsOf<'/media'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>Your uploads</h1>
        <p><a href="/">Back to feed</a></p>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
        {!d.available ? <p class="m-error">Uploads are unavailable: ffmpeg is not installed on this server.</p> : null}
        <form method="post" action={`/media/upload?csrf=${encodeURIComponent(d.csrfToken)}`} enctype="multipart/form-data" class="m-stack">
          <div class="m-field"><label for="file">Image, video or audio</label><input id="file" type="file" name="file" accept="image/*,video/*,audio/*" required /></div>
          <div class="m-field"><label for="alt">Description for people who cannot see or hear it</label><input id="alt" name="alt" maxlength="500" /></div>
          <button class="m-button" type="submit">Upload</button>
        </form>
        <p class="m-muted">Processing takes a few seconds for images and longer for video. Reload to see progress, then attach uploads when you post.</p>
      </section>

      {d.items.map((item) => (
        <section class="m-card m-stack">
          {item.preview !== null ? <img src={`/media/${item.id}/${item.preview}`} alt={item.alt} width="160" /> : null}
          {item.status === 'ready' && item.kind === 'audio' ? <audio controls preload="none" src={`/media/${item.id}/full`}></audio> : null}
          <p class="m-muted">{item.kind} · {item.status}{item.attached ? ' · used in a post' : ''}</p>
          <form method="post" action="/media/alt" class="m-stack">
            <input type="hidden" name="csrf" value={d.csrfToken} />
            <input type="hidden" name="id" value={item.id} />
            <div class="m-field"><label for={`alt-${item.id}`}>Description</label><input id={`alt-${item.id}`} name="alt" value={item.alt} maxlength="500" /></div>
            <button class="m-button" type="submit">Save description</button>
          </form>
          {!item.attached ? (
            <form method="post" action="/media/delete">
              <input type="hidden" name="csrf" value={d.csrfToken} />
              <input type="hidden" name="id" value={item.id} />
              <button class="m-button" type="submit">Delete</button>
            </form>
          ) : null}
        </section>
      ))}
    </main>
  )
}