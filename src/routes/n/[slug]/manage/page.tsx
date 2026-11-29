/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { regionName } from '../../../../regions/query.ts'
import type { loader } from './page.server.ts'

function Member(props: { csrf: string; slug: string; handle: string; action: string; label: string }): Child {
  return (
    <form method="post" action="/nests/member">
      <input type="hidden" name="csrf" value={props.csrf} /><input type="hidden" name="slug" value={props.slug} />
      <input type="hidden" name="handle" value={props.handle} /><input type="hidden" name="action" value={props.action} />
      <button class="m-button" type="submit">{props.label}</button>
    </form>
  )
}

export default function ManagePage(props: PageProps<ParamsOf<'/n/[slug]/manage'>, LoaderData<typeof loader>>): Child {
  const d = props.data
  const { nest, csrfToken: csrf } = d
  const section = (status: string) => d.members.filter((member) => member.status === status)
  const hidden = (name: string, value: string) => <input type="hidden" name={name} value={value} />
  return (
    <main class="m-shell m-stack">
      <p><a href={`/n/${nest.slug}`}>Back to {nest.name}</a></p>
      <h1>Manage {nest.name}</h1>
      {d.error !== null ? <p class="m-error" role="alert">{d.error}</p> : null}

      {section('pending').length > 0 ? (
        <section class="m-card m-stack">
          <h2>Requests</h2>
          {section('pending').map((member) => (
            <div class="m-choice"><a href={`/u/${member.handle}`}>@{member.handle}</a>
              <Member csrf={csrf} slug={nest.slug} handle={member.handle} action="approve" label="Approve" />
              <Member csrf={csrf} slug={nest.slug} handle={member.handle} action="deny" label="Deny" />
            </div>
          ))}
        </section>
      ) : null}

      <section class="m-card m-stack">
        <h2>Members</h2>
        {section('active').map((member) => (
          <div class="m-choice">
            <a href={`/u/${member.handle}`}>@{member.handle}</a> <span class="m-muted">{member.role}</span>
            {member.role !== 'owner' && !(member.role === 'moderator' && !d.isOwner) ? (
              <>
                <Member csrf={csrf} slug={nest.slug} handle={member.handle} action="kick" label="Remove" />
                <Member csrf={csrf} slug={nest.slug} handle={member.handle} action="ban" label="Ban" />
              </>
            ) : null}
            {d.isOwner && member.role === 'member' ? <Member csrf={csrf} slug={nest.slug} handle={member.handle} action="promote" label="Make moderator" /> : null}
            {d.isOwner && member.role === 'moderator' ? <Member csrf={csrf} slug={nest.slug} handle={member.handle} action="demote" label="Remove moderator" /> : null}
          </div>
        ))}
        <form method="post" action="/nests/member" class="m-stack">
          {hidden('csrf', csrf)}{hidden('slug', nest.slug)}{hidden('action', 'add')}
          <div class="m-field"><label for="handle">Add a bird by handle</label><input id="handle" name="handle" maxlength="24" required /></div>
          <button class="m-button" type="submit">Add</button>
        </form>
      </section>

      {section('banned').length > 0 ? (
        <section class="m-card m-stack">
          <h2>Banned</h2>
          {section('banned').map((member) => <div class="m-choice"><a href={`/u/${member.handle}`}>@{member.handle}</a><Member csrf={csrf} slug={nest.slug} handle={member.handle} action="unban" label="Unban" /></div>)}
        </section>
      ) : null}

      {d.isOwner ? (
        <>
          <form method="post" action="/nests/settings" class="m-card m-stack">
            <h2>Settings</h2>
            {hidden('csrf', csrf)}{hidden('slug', nest.slug)}
            <div class="m-field"><label for="name">Name</label><input id="name" name="name" value={nest.name} maxlength="60" required /></div>
            <div class="m-field"><label for="description">Description</label><textarea id="description" name="description" rows="3" maxlength="1000">{nest.description}</textarea></div>
            <div class="m-field">
              <label for="visibility">Who can join</label>
              <select id="visibility" name="visibility">
                {['public', 'restricted', 'private'].map((value) => <option value={value} selected={nest.visibility === value}>{value}</option>)}
              </select>
            </div>
            <div class="m-field">
              <label for="region">Region</label>
              <select id="region" name="region"><option value="">None</option>{d.regions.map((slug) => <option value={slug} selected={nest.region === slug}>{regionName(slug)}</option>)}</select>
            </div>
            <button class="m-button" type="submit">Save settings</button>
          </form>

          <section class="m-card m-stack">
            <h2>Rules</h2>
            {nest.rules.map((rule) => (
              <form method="post" action="/nests/rule" class="m-choice">
                {hidden('csrf', csrf)}{hidden('slug', nest.slug)}{hidden('title', '')}{hidden('body', '')}{hidden('remove', rule.id)}
                <span>{rule.title}</span><button class="m-button" type="submit">Remove</button>
              </form>
            ))}
            <form method="post" action="/nests/rule" class="m-stack">
              {hidden('csrf', csrf)}{hidden('slug', nest.slug)}
              <div class="m-field"><label for="title">New rule</label><input id="title" name="title" maxlength="80" required /></div>
              <div class="m-field"><label for="body">Details</label><textarea id="body" name="body" rows="2" maxlength="500"></textarea></div>
              <button class="m-button" type="submit">Add rule</button>
            </form>
          </section>

          <section class="m-card m-stack">
            <h2>Hand over or delete</h2>
            <form method="post" action="/nests/transfer" class="m-stack">
              {hidden('csrf', csrf)}{hidden('slug', nest.slug)}
              <div class="m-field"><label for="to">New owner (an active member)</label><input id="to" name="handle" maxlength="24" required /></div>
              <button class="m-button" type="submit">Transfer ownership</button>
            </form>
            <form method="post" action="/nests/delete">
              {hidden('csrf', csrf)}{hidden('slug', nest.slug)}
              <button class="m-button" type="submit">Delete this nest</button>
            </form>
          </section>
        </>
      ) : null}
    </main>
  )
}