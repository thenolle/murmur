import { describe, expect, test } from 'bun:test'
import { emptyManifest } from '../../src/art/scan.ts'
import { MessageError } from '../../src/messages/errors.ts'
import { openThread } from '../../src/messages/query.ts'
import { deleteMessage, leaveConversation, sendMessage } from '../../src/messages/service.ts'
import { openNest } from '../../src/nests/query.ts'
import type { NestInput } from '../../src/nests/service.ts'
import {
  NestError, addMember, addRule, createNest, deleteNest, joinNest, leaveNest, manageMember, transferNest, updateNest
} from '../../src/nests/service.ts'
import { createPost } from '../../src/posts/create.ts'
import type { PostInput } from '../../src/posts/create.ts'
import { PostError } from '../../src/posts/errors.ts'
import { getVisible, nestPosts } from '../../src/posts/query.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const art = emptyManifest()

const input = (extra: Partial<NestInput> = {}): NestInput => ({
  slug: 'garden-birds', name: 'Garden birds', description: '', visibility: 'public', regionId: null, ...extra
})

const text = (body: string) => ({ body, mediaId: null, replyToId: null })

const post = (db: ReturnType<typeof seededDb>, user: string, body: string, nestId: string | null, extra: Partial<PostInput> = {}): string =>
  createPost(db, user, {
    kind: 'chirp', body, title: null, visibility: 'nest', parentId: null, quoteOfId: null,
    sensitive: false, poll: null, mediaIds: [], nestId, ...extra
  })

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof NestError || error instanceof PostError || error instanceof MessageError ? error.code : 'other'
  }
  return undefined
}

function world() {
  const db = seededDb()
  const [a, b, c, d] = ['alpha', 'bravo', 'charlie', 'delta'].map((handle) => hatchedUser(db, handle)) as [string, string, string, string]
  const idOf = (viewer: string, slug: string): string => openNest(db, viewer, slug)?.id ?? ''
  return { db, a, b, c, d, idOf }
}

describe('creating and joining', () => {
  test('validates input and sets up an owner and a chat', () => {
    const { db, a, b } = world()
    for (const slug of ['a', '-bad', 'Bad Slug', 'x'.repeat(31)]) expect(codeOf(() => createNest(db, a, input({ slug })))).toBe('slug_invalid')
    expect(codeOf(() => createNest(db, a, input({ name: ' ' })))).toBe('name_invalid')
    expect(codeOf(() => createNest(db, a, input({ visibility: 'secret' })))).toBe('visibility_invalid')
    expect(codeOf(() => createNest(db, a, input({ regionId: 'atlantis' })))).toBe('unknown_region')

    expect(createNest(db, a, input({ regionId: 'palearctic' }))).toBe('garden-birds')
    expect(codeOf(() => createNest(db, b, input({ slug: 'GARDEN-BIRDS' })))).toBe('slug_taken')
    const page = openNest(db, a, 'garden-birds')
    expect(page).toMatchObject({ me: { role: 'owner', status: 'active' }, members: 1 })
    expect(page?.chatId).not.toBeNull()

    for (let index = 1; index < 5; index++) createNest(db, a, input({ slug: `nest-${index}` }))
    expect(codeOf(() => createNest(db, a, input({ slug: 'nest-9' })))).toBe('too_many')
  })

  test('public joins at once, restricted asks, private is invite only', () => {
    const { db, a, b, c } = world()
    createNest(db, a, input({ slug: 'open-nest' }))
    createNest(db, a, input({ slug: 'ask-nest', visibility: 'restricted' }))
    createNest(db, a, input({ slug: 'secret-nest', visibility: 'private' }))

    expect(joinNest(db, b, 'open-nest')).toBe('active')
    expect(codeOf(() => joinNest(db, b, 'open-nest'))).toBe('already_member')
    expect(joinNest(db, b, 'ask-nest')).toBe('pending')
    expect(codeOf(() => joinNest(db, b, 'ask-nest'))).toBe('pending')
    expect(codeOf(() => joinNest(db, c, 'secret-nest'))).toBe('forbidden')
    expect(openNest(db, c, 'secret-nest')).toBeNull()

    manageMember(db, a, 'ask-nest', 'bravo', 'approve')
    expect(openNest(db, b, 'ask-nest')?.me?.status).toBe('active')
    addMember(db, a, 'secret-nest', 'charlie')
    expect(openNest(db, c, 'secret-nest')?.chatId).not.toBeNull()

    expect(codeOf(() => leaveNest(db, a, 'open-nest'))).toBe('is_owner')
    leaveNest(db, b, 'open-nest')
    expect(openNest(db, b, 'open-nest')?.me).toBeNull()
  })
})

describe('roles', () => {
  test('moderators are limited and only the owner changes roles', () => {
    const { db, a, b, c, d } = world()
    createNest(db, a, input())
    for (const user of [b, c, d]) joinNest(db, user, 'garden-birds')

    expect(codeOf(() => manageMember(db, b, 'garden-birds', 'charlie', 'kick'))).toBe('forbidden')
    expect(codeOf(() => manageMember(db, a, 'garden-birds', 'alpha', 'kick'))).toBe('forbidden')
    manageMember(db, a, 'garden-birds', 'bravo', 'promote')
    expect(codeOf(() => manageMember(db, b, 'garden-birds', 'charlie', 'promote'))).toBe('forbidden')
    manageMember(db, a, 'garden-birds', 'charlie', 'promote')
    expect(codeOf(() => manageMember(db, b, 'garden-birds', 'charlie', 'ban'))).toBe('forbidden')

    manageMember(db, b, 'garden-birds', 'delta', 'ban')
    expect(codeOf(() => joinNest(db, d, 'garden-birds'))).toBe('banned')
    manageMember(db, b, 'garden-birds', 'delta', 'unban')
    expect(joinNest(db, d, 'garden-birds')).toBe('active')
    manageMember(db, b, 'garden-birds', 'delta', 'kick')
    expect(openNest(db, d, 'garden-birds')?.me).toBeNull()

    manageMember(db, a, 'garden-birds', 'charlie', 'demote')
    expect(openNest(db, c, 'garden-birds')?.me?.role).toBe('member')
  })
})

describe('nest posts', () => {
  test('follow the nest audience and need active membership', () => {
    const { db, a, b, c, idOf } = world()
    createNest(db, a, input({ slug: 'open-nest' }))
    createNest(db, a, input({ slug: 'secret-nest', visibility: 'private' }))
    joinNest(db, b, 'open-nest')
    addMember(db, a, 'secret-nest', 'bravo')
    const open = idOf(a, 'open-nest')
    const secret = idOf(a, 'secret-nest')

    const publicPost = post(db, b, 'hello open', open)
    const secretPost = post(db, b, 'hello secret', secret)
    expect(getVisible(db, null, publicPost)).not.toBeNull()
    expect(getVisible(db, c, secretPost)).toBeNull()
    expect(getVisible(db, a, secretPost)).not.toBeNull()

    expect(codeOf(() => post(db, c, 'sneaky', open))).toBe('forbidden')
    expect(codeOf(() => post(db, b, 'mismatch', null))).toBe('bad_visibility')
    expect(codeOf(() => post(db, b, 'quote', open, { quoteOfId: publicPost }))).toBe('forbidden')

    const reply = post(db, b, 'a reply', null, { visibility: 'public', parentId: publicPost })
    expect(getVisible(db, null, reply)?.nestId).toBe(open)
    expect(codeOf(() => post(db, c, 'outsider reply', null, { visibility: 'public', parentId: publicPost }))).toBe('forbidden')

    manageMember(db, a, 'open-nest', 'bravo', 'ban')
    expect(codeOf(() => post(db, b, 'banned', open))).toBe('forbidden')
    expect(nestPosts(db, art, null, open, null).items.map((item) => item.body)).toEqual(['hello open'])
    expect(nestPosts(db, art, c, secret, null).items).toEqual([])
  })
})

describe('nest chat', () => {
  test('follows membership, and moderators can clean up', () => {
    const { db, a, b, c } = world()
    createNest(db, a, input())
    joinNest(db, b, 'garden-birds')
    const chat = openNest(db, a, 'garden-birds')?.chatId ?? ''
    const message = sendMessage(db, b, chat, text('hi nest'))

    expect(codeOf(() => sendMessage(db, c, chat, text('let me in')))).toBe('not_member')
    expect(codeOf(() => leaveConversation(db, b, chat))).toBe('forbidden')

    joinNest(db, c, 'garden-birds')
    expect(codeOf(() => deleteMessage(db, c, message))).toBe('forbidden')
    manageMember(db, a, 'garden-birds', 'charlie', 'promote')
    deleteMessage(db, c, message)
    expect(openThread(db, a, chat, null)?.messages[0]).toMatchObject({ deleted: true })

    manageMember(db, a, 'garden-birds', 'bravo', 'kick')
    expect(codeOf(() => sendMessage(db, b, chat, text('again')))).toBe('not_member')
  })
})

describe('owner tools', () => {
  test('settings, rules, transfer and deletion', () => {
    const { db, a, b, c } = world()
    createNest(db, a, input({ visibility: 'restricted' }))
    joinNest(db, b, 'garden-birds')

    const settings = { name: 'Renamed', description: 'x', visibility: 'public', regionId: null }
    updateNest(db, a, 'garden-birds', settings)
    expect(openNest(db, b, 'garden-birds')).toMatchObject({ name: 'Renamed', me: { status: 'active' } })
    expect(codeOf(() => updateNest(db, b, 'garden-birds', settings))).toBe('forbidden')

    addRule(db, a, 'garden-birds', ' Be kind ', 'Always.')
    expect(openNest(db, a, 'garden-birds')?.rules.map((rule) => rule.title)).toEqual(['Be kind'])
    for (let index = 1; index < 10; index++) addRule(db, a, 'garden-birds', `Rule ${index}`, '')
    expect(codeOf(() => addRule(db, a, 'garden-birds', ' ', ''))).toBe('rule_invalid')
    expect(codeOf(() => addRule(db, a, 'garden-birds', 'Eleventh', ''))).toBe('too_many_rules')

    expect(codeOf(() => transferNest(db, a, 'garden-birds', 'charlie'))).toBe('not_found')
    transferNest(db, a, 'garden-birds', 'bravo')
    expect(openNest(db, a, 'garden-birds')?.me?.role).toBe('moderator')
    expect(openNest(db, b, 'garden-birds')?.me?.role).toBe('owner')

    expect(codeOf(() => deleteNest(db, a, 'garden-birds'))).toBe('forbidden')
    deleteNest(db, b, 'garden-birds')
    expect(openNest(db, b, 'garden-birds')).toBeNull()
    expect(codeOf(() => joinNest(db, c, 'garden-birds'))).toBe('not_found')
  })
})