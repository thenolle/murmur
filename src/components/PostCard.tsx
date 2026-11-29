/** @jsxImportSource @gambrel/view */
import type { Child } from '@gambrel/view'
import type { PostView } from '../posts/query.ts'
import type { Token } from '../posts/text.ts'
import { Avatar } from './Avatar.tsx'

function Body(props: { tokens: Token[] }): Child {
  return (
    <p class="m-body">
      {props.tokens.map((token) =>
        token.t === 'mention' ? <a href={`/u/${token.v}`}>@{token.v}</a>
        : token.t === 'tag' ? <a class="m-tag" href={`/tag/${encodeURIComponent(token.v.toLowerCase())}`}>#{token.v}</a>
        : token.t === 'link' ? <a href={token.v} rel="nofollow noopener noreferrer ugc" target="_blank">{token.v}</a>
        : token.v
      )}
    </p>
  )
}

export function Act(props: { path: string; id: string; csrf: string; back: string; label: string }): Child {
  return (
    <form method="post" action={props.path}>
      <input type="hidden" name="csrf" value={props.csrf} />
      <input type="hidden" name="id" value={props.id} />
      <input type="hidden" name="back" value={props.back} />
      <button class="m-button" type="submit">{props.label}</button>
    </form>
  )
}

function Poll(props: { post: PostView; csrf: string | null; back: string }): Child {
  const poll = props.post.poll
  if (poll === null) return null
  const canVote = poll.open && poll.voted.length === 0 && props.csrf !== null
  return canVote ? (
    <form method="post" action="/posts/vote" class="m-poll m-stack">
      <input type="hidden" name="csrf" value={props.csrf ?? ''} />
      <input type="hidden" name="id" value={props.post.id} />
      <input type="hidden" name="back" value={props.back} />
      {poll.options.map((option, index) => (
        <label class="m-choice">
          <input type={poll.multiple ? 'checkbox' : 'radio'} name={poll.multiple ? `opt${index}` : 'opt0'} value={option.id} /> {option.label}
        </label>
      ))}
      <button class="m-button" type="submit">Vote</button>
    </form>
  ) : (
    <div class="m-poll m-stack">
      {poll.options.map((option) => (
        <label>
          {option.label}{poll.voted.includes(option.id) ? ' (your vote)' : ''} · {option.votes}
          <progress value={option.votes} max={Math.max(poll.total, 1)}></progress>
        </label>
      ))}
      <p class="m-muted">{poll.total} vote{poll.total === 1 ? '' : 's'} · {poll.open ? 'open' : 'closed'}</p>
    </div>
  )
}

function Media(props: { items: PostView['media']; full: boolean }): Child {
  if (props.items.length === 0) return null
  return (
    <div class={`m-media m-media-${Math.min(props.items.length, 4)}`}>
      {props.items.map((item) =>
        item.kind === 'image' ? (
          <a href={`/media/${item.id}/full`}>
            <img
              src={`/media/${item.id}/${props.full ? 'full' : 'thumb'}`}
              alt={item.alt}
              loading="lazy"
              decoding="async"
              style={item.width && item.height ? `aspect-ratio:${item.width}/${item.height}` : ''}
            />
          </a>
        ) : item.kind === 'video' ? (
          <video controls preload="metadata" poster={`/media/${item.id}/poster`} src={`/media/${item.id}/full`} aria-label={item.alt}></video>
        ) : (
          <audio controls preload="none" src={`/media/${item.id}/full`} aria-label={item.alt}></audio>
        )
      )}
    </div>
  )
}

export function PostCard(props: { post: PostView; csrf: string | null; back: string; full: boolean }): Child {
  const { post, csrf, back, full } = props
  const iso = new Date(post.createdAt).toISOString()
  const content = (
    <div class="m-stack">
      {post.title !== null ? <h2><a href={`/p/${post.id}`}>{post.title}</a></h2> : null}
      {post.kind === 'article' && !full ? (
        <p class="m-body">{post.body.slice(0, 240)}{post.body.length > 240 ? '…' : ''}</p>
      ) : (
        <Body tokens={post.tokens} />
      )}
      {post.quote === 'unavailable' ? (
        <p class="m-quote m-muted">This post is unavailable.</p>
      ) : post.quote !== null ? (
        <blockquote class="m-quote">
          <a href={`/p/${post.quote.id}`}>{post.quote.name} @{post.quote.handle}</a>
          <p class="m-body">{post.quote.body}</p>
        </blockquote>
      ) : null}
      <Poll post={post} csrf={csrf} back={back} />
      <Media items={post.media} full={full} />
    </div>
  )

  return (
    <article class="m-card m-post m-stack">
      {post.repostedBy !== null ? <p class="m-muted">Reposted by @{post.repostedBy}</p> : null}
      <header class="m-post-head">
        {post.author.avatar !== null ? <Avatar view={post.author.avatar} size={40} /> : null}
        <a href={`/u/${post.author.handle}`}><strong>{post.author.name}</strong> @{post.author.handle}</a>
        {post.nest !== null ? <a class="m-tag" href={`/n/${post.nest.slug}`}>in {post.nest.name}</a> : null}
        <span class="m-muted">·</span>
        <a href={`/p/${post.id}`}><time datetime={iso}>{iso.slice(0, 16).replace('T', ' ')}</time></a>
        {post.editedAt !== null ? <span class="m-muted">(edited)</span> : null}
      </header>
      {post.sensitive && post.me?.mine !== true ? (
        <details class="m-sensitive"><summary>Sensitive content</summary>{content}</details>
      ) : (
        content
      )}
      <footer class="m-post-actions">
        <a href={`/p/${post.id}`}>Replies {post.counts.replies}</a>
        {csrf !== null && post.me !== null && !post.me.mine
          ? <a href={`/report?type=post&id=${post.id}`}>Report</a>
          : null}
        {csrf !== null && post.me !== null ? (
          <>
            {post.me.perched
              ? <Act path="/posts/unperch" id={post.id} csrf={csrf} back={back} label={`Perched ${post.counts.perches}`} />
              : <Act path="/posts/perch" id={post.id} csrf={csrf} back={back} label={`Perch ${post.counts.perches}`} />}
            {post.visibility === 'public'
              ? post.me.reposted
                ? <Act path="/posts/unrepost" id={post.id} csrf={csrf} back={back} label={`Reposted ${post.counts.reposts}`} />
                : <Act path="/posts/repost" id={post.id} csrf={csrf} back={back} label={`Repost ${post.counts.reposts}`} />
              : null}
            {post.me.bookmarked
              ? <Act path="/posts/unbookmark" id={post.id} csrf={csrf} back={back} label="Saved" />
              : <Act path="/posts/bookmark" id={post.id} csrf={csrf} back={back} label="Save" />}
          </>
        ) : (
          <span class="m-muted">{post.counts.perches} perches</span>
        )}
      </footer>
    </article>
  )
}