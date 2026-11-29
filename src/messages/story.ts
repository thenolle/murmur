import type { Db } from '../db/database.ts'
import { getStory } from '../stories/query.ts'
import { StoryError } from '../stories/service.ts'
import { sendMessage, startDm } from './service.ts'

export function replyToStory(db: Db, userId: string, storyId: string, body: string, now: number = Date.now()): string {
  return db.transaction((tx) => {
    const story = getStory(tx, userId, storyId, now)
    if (!story) throw new StoryError('not_found')
    if (story.authorId === userId) throw new StoryError('forbidden')
    const conversation = startDm(tx, userId, story.handle, now)
    sendMessage(tx, userId, conversation, { body, mediaId: null, replyToId: null, storyId }, now)
    return conversation
  })
}