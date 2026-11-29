/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { reportReasons } from '../../moderation/reports.ts'
import type { loader } from './page.server.ts'

export default function ReportPage(props: PageProps<ParamsOf<'/report'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  if (d.sent) return <main class="m-shell m-stack"><p class="m-card" role="status">Thanks. A moderator will take a look.</p><a href="/">Back home</a></main>
  return (
    <main class="m-shell m-stack">
      <h1>Report</h1>
      <p class="m-muted">Reporting a {d.type}. Reports are reviewed by people, and the bird you report is not told who reported them.</p>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      <form method="post" action="/reports/create" class="m-card m-stack">
        <input type="hidden" name="csrf" value={d.csrfToken} /><input type="hidden" name="type" value={d.type} /><input type="hidden" name="id" value={d.id} />
        <div class="m-field">
          <label for="reason">What is wrong?</label>
          <select id="reason" name="reason">{reportReasons.map((reason) => <option value={reason}>{reason.replace('_', ' ')}</option>)}</select>
        </div>
        <div class="m-field"><label for="details">Details (optional)</label><textarea id="details" name="details" rows="4" maxlength="500"></textarea></div>
        <button class="m-button" type="submit">Send report</button>
      </form>
    </main>
  )
}