/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { ProposalCard } from '../../components/ProposalCard.tsx'
import type { loader } from './page.server.ts'

export default function ProposalsPage(props: PageProps<ParamsOf<'/proposals'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  return (
    <main class="m-shell m-stack">
      <h1>Species suggestions</h1>
      <p class="m-muted">Birds vote, and moderators decide. Suggest changes from any <a href="/species">species page</a>.</p>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}
      {d.open.length === 0 ? <p class="m-card m-muted">Nothing is waiting for a decision.</p> : null}
      {d.open.map((proposal) => <ProposalCard proposal={proposal} csrf={d.csrfToken} back="/proposals" staff={d.staff} />)}
      {d.decided.length > 0 ? <h2>Recently decided</h2> : null}
      {d.decided.map((proposal) => <ProposalCard proposal={proposal} csrf={null} back="/proposals" staff={false} />)}
    </main>
  )
}