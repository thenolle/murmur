/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import type { loader } from './page.server.ts'

export default function FiltersPage(props: PageProps<ParamsOf<'/mod/filters'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />
  return (
    <main class="m-shell m-stack">
      <p><a href="/mod">Moderation</a></p>
      <h1>Filters</h1>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}

      <form method="get" action="/mod/filters" class="m-card m-stack">
        <div class="m-field"><label for="try">Try a text</label><textarea id="try" name="try" rows="2" maxlength="500">{d.tried}</textarea></div>
        <button class="m-button" type="submit">Check</button>
        {d.tried !== '' ? <p>{d.matched.length === 0 ? 'No rule matches.' : `Matches: ${d.matched.map((rule) => `${rule.kind} "${rule.pattern}" (${rule.action})`).join(', ')}`}</p> : null}
      </form>

      <form method="post" action="/mod/filter/add" class="m-card m-stack">
        {hidden('csrf', d.csrfToken)}
        <h2>Add a rule</h2>
        <div class="m-field"><label for="kind">Kind</label><select id="kind" name="kind"><option value="word">Word or phrase</option><option value="link">Link contains</option><option value="domain">Domain</option></select></div>
        <div class="m-field"><label for="pattern">Pattern</label><input id="pattern" name="pattern" maxlength="80" required /></div>
        <div class="m-field"><label for="action">Action</label><select id="action" name="action"><option value="flag">Flag for review</option><option value="limit">Flag and slow mode</option><option value="block">Block</option></select></div>
        <div class="m-field"><label for="scope">Applies to</label><select id="scope" name="scope"><option value="all">Posts and messages</option><option value="posts">Posts</option><option value="messages">Messages</option></select></div>
        <div class="m-field"><label for="severity">Severity (1 to 10)</label><input id="severity" name="severity" value="5" inputmode="numeric" maxlength="2" /></div>
        <button class="m-button" type="submit">Add</button>
      </form>

      <h2>Rules ({d.rules.length})</h2>
      {d.rules.map((rule) => (
        <article class="m-card m-choice">
          <span>{rule.kind} "{rule.pattern}" → {rule.action} · {rule.scope} · severity {rule.severity}{rule.enabled ? '' : ' · off'}</span>
          <form method="post" action="/mod/filter/toggle">{hidden('csrf', d.csrfToken)}{hidden('id', rule.id)}{hidden('enabled', rule.enabled ? '0' : '1')}<button class="m-button" type="submit">{rule.enabled ? 'Turn off' : 'Turn on'}</button></form>
          <form method="post" action="/mod/filter/delete">{hidden('csrf', d.csrfToken)}{hidden('id', rule.id)}<button class="m-button" type="submit">Delete</button></form>
        </article>
      ))}

      <h2>Blocked images ({d.blocked.length})</h2>
      {d.blocked.map((item) => (
        <article class="m-card m-choice">
          <span>{item.phash} · {item.reason}</span>
          <form method="post" action="/mod/blocklist/remove">{hidden('csrf', d.csrfToken)}{hidden('phash', item.phash)}<button class="m-button" type="submit">Unblock</button></form>
        </article>
      ))}
    </main>
  )
}