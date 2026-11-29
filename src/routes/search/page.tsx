/** @jsxImportSource @gambrel/view */
import type { LoaderData, PageProps, ParamsOf } from '@gambrel/router'
import type { Child } from '@gambrel/view'
import { PostCard } from '../../components/PostCard.tsx'
import type { loader } from './page.server.ts'

export default function SearchPage(props: PageProps<ParamsOf<'/search'>, LoaderData<typeof loader>>): Child {
  const { q, type, csrfToken, posts, next, people, tags } = props.data
  const tab = (value: string, label: string): Child => (
    <a href={`/search?q=${encodeURIComponent(q)}&type=${value}`} aria-current={type === value ? 'page' : undefined}>{label}</a>
  )
  const back = `/search?q=${encodeURIComponent(q)}&type=${type}`
  return (
    <main class="m-shell m-stack">
      <form method="get" action="/search" role="search" class="m-card m-stack">
        <input type="hidden" name="type" value={type} />
        <div class="m-field"><label for="q">Search</label><input id="q" name="q" type="search" value={q} maxlength="100" required /></div>
        <button class="m-button" type="submit">Search</button>
        <p>{tab('posts', 'Posts')} · {tab('birds', 'Birds')} · {tab('tags', 'Tags')}</p>
      </form>

      {q === '' ? <p class="m-card m-muted">Type something to search.</p> : null}
      {type === 'posts' ? posts.map((post) => <PostCard post={post} csrf={csrfToken} back={back} full={false} />) : null}
      {type === 'posts' && q !== '' && posts.length === 0 ? <p class="m-card m-muted">No posts found.</p> : null}
      {next !== null ? <a class="m-button" href={`/search?q=${encodeURIComponent(q)}&type=posts&cursor=${encodeURIComponent(next)}`}>More results</a> : null}

      {type === 'birds' ? (
        <ul class="m-card m-stack">
          {people.map((person) => <li><a href={`/u/${person.handle}`}>{person.name} @{person.handle}</a></li>)}
          {q !== '' && people.length === 0 ? <li class="m-muted">No birds found.</li> : null}
        </ul>
      ) : null}
      {type === 'tags' ? (
        <ul class="m-chips">
          {tags.map((tag) => <li><a class="m-button" href={`/tag/${encodeURIComponent(tag)}`}>#{tag}</a></li>)}
          {q !== '' && tags.length === 0 ? <li class="m-muted">No tags found.</li> : null}
        </ul>
      ) : null}
    </main>
  )
}