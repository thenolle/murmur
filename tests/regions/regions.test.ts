import { describe, expect, test } from 'bun:test'
import { MessageError } from '../../src/messages/errors.ts'
import { sendMessage } from '../../src/messages/service.ts'
import { NestError, createNest } from '../../src/nests/service.ts'
import { joinRegionChat, leaveRegionChat } from '../../src/regions/chat.ts'
import { listRegions, openRegion, regionName } from '../../src/regions/query.ts'
import { hatchedUser, seededDb } from '../helpers/db.ts'

const nest = (slug: string, visibility = 'public') => ({ slug, name: 'A nest', description: '', visibility, regionId: 'palearctic' })

const codeOf = (fn: () => unknown): string | undefined => {
  try {
    fn()
  } catch (error) {
    return error instanceof NestError || error instanceof MessageError ? error.code : 'other'
  }
  return undefined
}

describe('regions', () => {
  test('lists the seeded regions with counts and hides private nests', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    createNest(db, a, nest('open-nest'))
    createNest(db, a, nest('secret-nest', 'private'))
    const regions = listRegions(db)
    expect(regions).toHaveLength(8)
    const found = regions.find((region) => region.slug === 'palearctic')
    expect(found?.nests).toBe(1)
    expect(found?.species).toBeGreaterThan(0)
    expect(regionName('open-sea')).toBe('Open sea')
  })

  test('region pages show nests and species, and the chat is opt in', () => {
    const db = seededDb()
    const a = hatchedUser(db, 'alpha')
    const b = hatchedUser(db, 'bravo')
    createNest(db, a, nest('open-nest'))

    const page = openRegion(db, a, 'palearctic')
    expect(page?.nestList.map((item) => item.slug)).toEqual(['open-nest'])
    expect(page?.speciesList.length).toBeGreaterThan(0)
    expect(page?.chatId).toBeNull()

    const chat = joinRegionChat(db, a, 'palearctic')
    expect(openRegion(db, a, 'palearctic')).toMatchObject({ chatId: chat, joined: true })
    expect(joinRegionChat(db, b, 'palearctic')).toBe(chat)
    sendMessage(db, b, chat, { body: 'hello region', mediaId: null, replyToId: null })
    leaveRegionChat(db, b, 'palearctic')
    expect(codeOf(() => sendMessage(db, b, chat, { body: 'again', mediaId: null, replyToId: null }))).toBe('not_member')

    expect(openRegion(db, a, 'atlantis')).toBeNull()
    expect(codeOf(() => joinRegionChat(db, a, 'atlantis'))).toBe('not_found')
  })
})