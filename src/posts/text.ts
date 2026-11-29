export const limits = { chirp: 300, article: 20_000, title: 200, editMs: 30 * 60_000, pollMinMinutes: 5, pollMaxMinutes: 10_080, tags: 10, mentions: 10 } as const

export type Token =
  | { t: 'text'; v: string }
  | { t: 'mention'; v: string }
  | { t: 'tag'; v: string }
  | { t: 'link'; v: string }

const pattern = /(?<![\p{L}\p{N}_@#])(?:@([a-z0-9_]{3,24})|#([\p{L}\p{N}_]{1,50}))|https?:\/\/[^\s<>"']{1,300}/giu

function safeUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function tokenize(body: string): Token[] {
  const tokens: Token[] = []
  let last = 0
  const text = (value: string): void => {
    if (value !== '') tokens.push({ t: 'text', v: value })
  }
  for (const match of body.matchAll(pattern)) {
    const index = match.index ?? 0
    let end = index + match[0].length
    let token: Token | null = null
    if (match[1] !== undefined) token = { t: 'mention', v: match[1].toLowerCase() }
    else if (match[2] !== undefined) token = /^\d+$/.test(match[2]) ? null : { t: 'tag', v: match[2] }
    else {
      const url = match[0].replace(/[.,;:!?)\]]+$/, '')
      end = index + url.length
      token = safeUrl(url) ? { t: 'link', v: url } : null
    }
    if (token === null) continue
    text(body.slice(last, index))
    tokens.push(token)
    last = end
  }
  text(body.slice(last))
  return tokens
}

export function extract(body: string): { mentions: string[]; tags: string[] } {
  const mentions = new Set<string>()
  const tags = new Set<string>()
  for (const token of tokenize(body)) {
    if (token.t === 'mention') mentions.add(token.v)
    if (token.t === 'tag') tags.add(token.v.toLowerCase())
  }
  return { mentions: [...mentions].slice(0, limits.mentions), tags: [...tags].slice(0, limits.tags) }
}

export function cleanBody(raw: string): string | null {
  const body = raw.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(body) ? null : body
}

export const size = (body: string): number => [...body].length

export function slugify(title: string): string {
  return title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)
}

export function ftsQuery(raw: string): string | null {
  const terms = raw.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 6) ?? []
  return terms.length === 0 ? null : terms.map((term) => `"${term}"*`).join(' ')
}