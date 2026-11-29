/** @jsxImportSource @gambrel/view */
import type { Child } from '@gambrel/view'
import type { ProposalView } from '../species/proposals.ts'

function Vote(props: { csrf: string; id: string; value: string; back: string; label: string; pressed: boolean }): Child {
  return (
    <form method="post" action="/proposals/vote">
      <input type="hidden" name="csrf" value={props.csrf} /><input type="hidden" name="id" value={props.id} />
      <input type="hidden" name="value" value={props.pressed ? '0' : props.value} /><input type="hidden" name="back" value={props.back} />
      <button class="m-button" type="submit" aria-pressed={props.pressed ? 'true' : 'false'}>{props.label}</button>
    </form>
  )
}

export function ProposalCard(props: { proposal: ProposalView; csrf: string | null; back: string; staff: boolean }): Child {
  const { proposal, csrf, back } = props
  const open = proposal.status === 'open'
  return (
    <article class="m-card m-stack">
      <p><strong>{proposal.text}</strong></p>
      <p class="m-muted"><a href={`/species/${proposal.speciesId}`}>{proposal.speciesName}</a> · {proposal.kind} · by @{proposal.author ?? 'someone'} · score {proposal.score}{!open ? ` · ${proposal.status}` : ''}</p>
      {proposal.note !== null ? <p class="m-muted">Reviewer note: {proposal.note}</p> : null}
      {open && csrf !== null ? (
        <div class="m-post-actions">
          <Vote csrf={csrf} id={proposal.id} value="1" back={back} label="Agree" pressed={proposal.mine === 1} />
          <Vote csrf={csrf} id={proposal.id} value="-1" back={back} label="Disagree" pressed={proposal.mine === -1} />
          {proposal.canWithdraw ? (
            <form method="post" action="/proposals/withdraw">
              <input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="id" value={proposal.id} /><input type="hidden" name="back" value={back} />
              <button class="m-button" type="submit">Withdraw</button>
            </form>
          ) : null}
        </div>
      ) : null}
      {csrf !== null && !proposal.canWithdraw ? <a href={`/report?type=proposal&id=${proposal.id}`}>Report</a> : null}
      {open && props.staff && csrf !== null ? (
        <form method="post" action="/proposals/resolve" class="m-stack">
          <input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="id" value={proposal.id} /><input type="hidden" name="back" value={back} />
          <div class="m-field"><label for={`note-${proposal.id}`}>Note (optional)</label><input id={`note-${proposal.id}`} name="note" maxlength="300" /></div>
          <div class="m-choice">
            <button class="m-button" type="submit" name="decision" value="accept">Accept</button>
            <button class="m-button" type="submit" name="decision" value="reject">Reject</button>
          </div>
        </form>
      ) : null}
    </article>
  )
}