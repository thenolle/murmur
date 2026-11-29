/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

function PersonRow(props: { csrf: string; handle: string; name: string; actions: { path: string; label: string; extra?: [string, string] }[] }): Child {
  return (
    <li class="m-choice">
      <a href={`/u/${props.handle}`}>{props.name} (@{props.handle})</a>
      {props.actions.map((action) => (
        <form method="post" action={action.path}>
          <input type="hidden" name="csrf" value={props.csrf} />
          <input type="hidden" name="handle" value={props.handle} />
          {action.extra ? <input type="hidden" name={action.extra[0]} value={action.extra[1]} /> : null}
          <button class="m-button" type="submit">{action.label}</button>
        </form>
      ))}
    </li>
  )
}

export default function SettingsPage(props: PageProps<ParamsOf<'/settings'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <section class="m-card m-stack">
        <h1>Settings</h1>
        <p><a href={`/u/${d.handle}`}>View my profile</a> · <a href="/bookmarks">Saved</a> · <a href="/lists">Lists</a> · <a href="/media">Uploads</a> · <a href="/wardrobe">Wardrobe</a> · <a href="/wallet">Wallet</a> · <a href="/stories/archive">Story archive</a> · <a href="/">Home</a></p>
        {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      </section>

      <section class="m-card">
        <form method="post" action="/settings/profile" class="m-stack">
          <h2>Profile</h2>
          <input type="hidden" name="csrf" value={d.csrfToken} />
          <div class="m-field"><label for="displayName">Name</label><input id="displayName" name="displayName" value={d.displayName} maxlength="40" required /></div>
          <div class="m-field"><label for="bio">Bio</label><textarea id="bio" name="bio" rows="4" maxlength="500">{d.bio}</textarea></div>
          <div class="m-field">
            <label for="visibility">Who sees my profile</label>
            <select id="visibility" name="visibility">
              <option value="public" selected={d.visibility === 'public'}>Everyone</option>
              <option value="flock" selected={d.visibility === 'flock'}>My flock only (follows need my approval)</option>
              <option value="private" selected={d.visibility === 'private'}>Just me (no new followers)</option>
            </select>
          </div>
          <button class="m-button" type="submit">Save profile</button>
        </form>
      </section>

      <section class="m-card">
        <form method="post" action="/settings/privacy" class="m-stack">
          <h2>Privacy</h2>
          <input type="hidden" name="csrf" value={d.csrfToken} />
          {d.privacy.map((setting) => (
            <div class="m-field">
              <label for={setting.key}>{setting.label}</label>
              <select id={setting.key} name={setting.key}>
                {setting.options.map((option) => <option value={option} selected={setting.value === option}>{option}</option>)}
              </select>
            </div>
          ))}
          <button class="m-button" type="submit">Save privacy</button>
        </form>
      </section>

      <section class="m-card">
        <form method="post" action="/settings/notifications" class="m-stack">
          <h2>Notifications</h2>
          <input type="hidden" name="csrf" value={d.csrfToken} />
          {d.notify.map((group) => (
            <div class="m-field">
              <label for={`n-${group.key}`}>{group.label}</label>
              <select id={`n-${group.key}`} name={group.key}>
                <option value="on" selected={group.on}>On</option>
                <option value="off" selected={!group.on}>Off</option>
              </select>
            </div>
          ))}
          <button class="m-button" type="submit">Save notifications</button>
        </form>
      </section>

      <section class="m-card m-stack" aria-labelledby="push-title">
        <h2 id="push-title">Push notifications</h2>
        <p class="m-muted">Get a heads-up on this device when something new arrives. The content itself never leaves Murmur: your device asks us what it is.</p>
        <button id="push-toggle" class="m-button" type="button">Turn on push notifications</button>
        <p id="push-status" role="status" class="m-muted"></p>
      </section>

      <section class="m-card m-stack">
        <h2>Follow requests</h2>
        {d.requests.length === 0 ? <p class="m-muted">No pending requests.</p> : null}
        <ul class="m-stack">
          {d.requests.map((p) => (
            <PersonRow csrf={d.csrfToken} handle={p.handle} name={p.name} actions={[{ path: '/social/respond', label: 'Accept', extra: ['accept', 'yes'] }, { path: '/social/respond', label: 'Decline', extra: ['accept', 'no'] }]} />
          ))}
        </ul>
        <h2>Blocked</h2>
        {d.blocked.length === 0 ? <p class="m-muted">Nobody blocked.</p> : null}
        <ul class="m-stack">
          {d.blocked.map((p) => <PersonRow csrf={d.csrfToken} handle={p.handle} name={p.name} actions={[{ path: '/social/unblock', label: 'Unblock', extra: ['back', '/settings'] }]} />)}
        </ul>
        <h2>Muted</h2>
        {d.muted.length === 0 ? <p class="m-muted">Nobody muted.</p> : null}
        <ul class="m-stack">
          {d.muted.map((p) => <PersonRow csrf={d.csrfToken} handle={p.handle} name={p.name} actions={[{ path: '/social/unmute', label: 'Unmute', extra: ['back', '/settings'] }]} />)}
        </ul>
      </section>

      <section class="m-card m-stack">
        <h2>Muted words</h2>
        <form method="post" action="/social/word-add" class="m-stack">
          <input type="hidden" name="csrf" value={d.csrfToken} />
          <div class="m-field"><label for="phrase">Word or phrase</label><input id="phrase" name="phrase" maxlength="80" required /></div>
          <label class="m-choice"><input type="checkbox" name="whole" value="on" /> Whole word only</label>
          <button class="m-button" type="submit">Mute word</button>
        </form>
        <ul class="m-stack">
          {d.words.map((word) => (
            <li class="m-choice">
              {word.phrase}{word.wholeWord ? ' (whole word)' : ''}
              <form method="post" action="/social/word-remove">
                <input type="hidden" name="csrf" value={d.csrfToken} />
                <input type="hidden" name="id" value={word.id} />
                <button class="m-button" type="submit">Remove</button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section class="m-card m-stack">
        <h2>Your data</h2>
        <p class="m-muted">Download everything Murmur holds about you as a JSON file. You can do this three times an hour.</p>
        <a class="m-button" href="/settings/export">Download my data</a>
        <h2>Delete account</h2>
        <p class="m-muted">This permanently removes your account, bird, flock, items and messages. It cannot be undone.</p>
        <form method="post" action="/settings/delete" class="m-stack">
          <input type="hidden" name="csrf" value={d.csrfToken} />
          <div class="m-field"><label for="confirm">Type your handle (@{d.handle}) to confirm</label><input id="confirm" name="confirm" autocomplete="off" required /></div>
          <button class="m-button" type="submit">Delete my account</button>
        </form>
      </section>
    </main>
  )
}