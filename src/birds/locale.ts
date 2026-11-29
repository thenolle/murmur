import { locales } from '../shared/locales.ts'

const supported: readonly string[] = locales

export function isLocale(value: string): boolean {
  return supported.includes(value)
}

export function pickLocale(header: string | null): string {
  const fallback = supported.includes('en') ? 'en' : (supported[0] ?? 'en')
  if (!header) return fallback
  const wanted = header
    .split(',')
    .map((part) => {
      const [tag = '', ...rest] = part.trim().split(';')
      const q = rest.map((item) => item.trim()).find((item) => item.startsWith('q='))
      return { tag: tag.toLowerCase(), q: q ? Number(q.slice(2)) : 1 }
    })
    .filter((entry) => entry.tag.length > 0 && Number.isFinite(entry.q))
    .sort((a, b) => b.q - a.q)
  for (const { tag } of wanted) {
    const primary = tag.split('-')[0] ?? ''
    const match = supported.find((l) => l.toLowerCase() === tag) ?? supported.find((l) => l.toLowerCase() === primary)
    if (match) return match
  }
  return fallback
}