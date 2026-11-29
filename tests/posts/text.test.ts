import { describe, expect, test } from 'bun:test'
import { cleanBody, extract, size, slugify, tokenize } from '../../src/posts/text.ts'

describe('tokenize', () => {
  test('finds mentions, hashtags and links in order', () => {
    expect(tokenize('hi @Wren see #Nests at https://example.com/a?b=1.')).toEqual([
      { t: 'text', v: 'hi ' }, { t: 'mention', v: 'wren' }, { t: 'text', v: ' see ' }, { t: 'tag', v: 'Nests' },
      { t: 'text', v: ' at ' }, { t: 'link', v: 'https://example.com/a?b=1' }, { t: 'text', v: '.' }
    ])
  })

  test('ignores emails, numeric tags and unsafe schemes', () => {
    expect(tokenize('mail me a@bcd.io #123 javascript:alert(1)').every((token) => token.t === 'text')).toBe(true)
  })
})

describe('helpers', () => {
  test('extract dedupes and lowercases', () => {
    expect(extract('#Bird #bird @pip_1 @pip_1')).toEqual({ mentions: ['pip_1'], tags: ['bird'] })
  })

  test('cleanBody normalizes and rejects control characters', () => {
    expect(cleanBody('  a\r\n\r\n\r\n\r\nb  ')).toBe('a\n\nb')
    expect(cleanBody('bell\u0007')).toBeNull()
    expect(size('a😀')).toBe(2)
    expect(slugify('My Great Day!')).toBe('my-great-day')
  })
})