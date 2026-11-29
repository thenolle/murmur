/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { Avatar } from '../components/Avatar.tsx'
import { PostCard } from '../components/PostCard.tsx'
import { brand } from '../shared/brand.ts'
import type { loader } from './page.server.ts'

export default function HomePage(props: PageProps<ParamsOf<'/'>, LoaderData<typeof loader>>): Child {
  const { viewer, me, feed, next, error, uploads, tray } = props.data
  if (viewer === null) {
    return (
      <main class="m-shell">
        <section class="m-card m-stack">
          <h1>{brand.name}</h1>
          <p>{brand.tagline}</p>
          <p class="m-muted">{brand.lore}</p>
          <a class="m-button" href="/auth/google/login">Sign in with Google</a>
        </section>
      </main>
    )
  }
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>{brand.name}</h1>
        <p>
          {me !== null ? <a href={`/u/${me.handle}`}>@{me.handle}</a> : null} · <a href="/write">Write an article</a> · <a href="/wardrobe">Wardrobe</a> · <a href="/settings">Settings</a>
        </p>
        <form method="post" action="/auth/logout">
          <input type="hidden" name="csrf" value={viewer.csrfToken} />
          <button class="m-button" type="submit">Sign out</button>
        </form>
      </section>

      <section class="m-card">
        <form method="post" action="/posts/create" class="m-stack">
          <input type="hidden" name="csrf" value={viewer.csrfToken} />
          <input type="hidden" name="back" value="/" />
          {error !== null ? <p class="m-error" role="alert">{error}</p> : null}
          <div class="m-field"><label for="body">What is on your wing?</label><textarea id="body" name="body" rows="3" maxlength="300" required></textarea></div>
          <div class="m-field">
            <label for="visibility">Who can see this</label>
            <select id="visibility" name="visibility">
              <option value="public">Everyone</option>
              <option value="flock">My flock</option>
              <option value="mentioned">Only people I mention</option>
            </select>
          </div>
          <label class="m-choice"><input type="checkbox" name="sensitive" value="on" /> Sensitive content</label>
          <details>
            <summary>Make it a poll</summary>
            <div class="m-stack">
              <div class="m-field"><label for="options">Options (one per line, 2 to 4)</label><textarea id="options" name="options" rows="4"></textarea></div>
              <div class="m-field">
                <label for="minutes">Closes after</label>
                <select id="minutes" name="minutes">
                  <option value="60">1 hour</option>
                  <option value="1440">1 day</option>
                  <option value="4320">3 days</option>
                  <option value="10080">7 days</option>
                </select>
              </div>
              <label class="m-choice"><input type="checkbox" name="multiple" value="on" /> Allow several answers</label>
            </div>
          </details>
          <details>
            <summary>Attach uploads ({uploads.length}) · <a href="/media">Manage</a></summary>
            <div class="m-stack">
              {uploads.map((item, index) => (
                <label class="m-choice"><input type="checkbox" name={`m${index}`} value={item.id} /> {item.kind}: {item.alt || item.id}</label>
              ))}
              <p class="m-muted">Up to 10 images, or one video, or one audio clip.</p>
            </div>
          </details>
          <div class="m-choice">
            <button class="m-button" type="submit" name="kind" value="chirp">Chirp</button>
            <button class="m-button" type="submit" name="kind" value="poll">Post poll</button>
          </div>
        </form>
      </section>

      <section aria-label="Stories">
        <ul class="m-tray">
          <li><a href="/stories/new"><span class="m-ring seen"><span class="m-avatar-empty" style="width:56px;height:56px;border-radius:50%">+</span></span>Your story</a></li>
          {tray.map((item) => (
            <li>
              <a href={`/stories/${item.handle}`}>
                <span class={`m-ring ${item.unseen ? '' : 'seen'}`}>{item.avatar !== null ? <Avatar view={item.avatar} size={56} /> : null}</span>
                {item.mine ? 'You' : item.name}
              </a>
            </li>
          ))}
        </ul>
      </section>

      {feed.length === 0 ? <p class="m-card m-muted">Your feed is quiet. Chirp something, or join a flock from a profile.</p> : null}
      {feed.map((post) => <PostCard post={post} csrf={viewer.csrfToken} back="/" full={false} />)}
      {next !== null ? <a class="m-button" href={`/?cursor=${encodeURIComponent(next)}`}>Older posts</a> : null}
    </main>
  )
}