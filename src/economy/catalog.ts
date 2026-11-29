import type { Db } from '../db/database.ts'

export type Metric = 'posts' | 'replies' | 'follows' | 'stories' | 'messages' | 'bookmarks'

export const questCatalog = [
  { id: 'daily-post', kind: 'daily', title: 'Chirp once today', metric: 'posts', target: 1, reward: 30 },
  { id: 'daily-reply', kind: 'daily', title: 'Reply to another bird', metric: 'replies', target: 1, reward: 30 },
  { id: 'daily-story', kind: 'daily', title: 'Share a story', metric: 'stories', target: 1, reward: 40 },
  { id: 'weekly-posts', kind: 'weekly', title: 'Post 7 times this week', metric: 'posts', target: 7, reward: 200 },
  { id: 'weekly-friends', kind: 'weekly', title: 'Follow 3 birds this week', metric: 'follows', target: 3, reward: 150 },
  { id: 'weekly-chat', kind: 'weekly', title: 'Send 20 messages this week', metric: 'messages', target: 20, reward: 150 }
] as const satisfies readonly { id: string; kind: 'daily' | 'weekly'; title: string; metric: Metric; target: number; reward: number }[]

const achievements = [
  { id: 'first-chirp', title: 'First chirp', metric: 'posts', atLeast: 1, reward: 50 },
  { id: 'chatterbox', title: 'Chatterbox', metric: 'posts', atLeast: 100, reward: 500 },
  { id: 'sociable', title: 'Sociable', metric: 'follows', atLeast: 25, reward: 300 },
  { id: 'storyteller', title: 'Storyteller', metric: 'stories', atLeast: 20, reward: 300 },
  { id: 'collector', title: 'Collector', metric: 'bookmarks', atLeast: 25, reward: 150 },
  { id: 'conversationalist', title: 'Conversationalist', metric: 'messages', atLeast: 200, reward: 300 }
] as const satisfies readonly { id: string; title: string; metric: Metric; atLeast: number; reward: number }[]

const titles = new Map<string, string>([...questCatalog, ...achievements].map((entry): [string, string] => [entry.id, entry.title]))
export const titleOf = (id: string): string => titles.get(id) ?? id

export function syncEconomy(db: Db): void {
  db.transaction((tx) => {
    for (const quest of questCatalog) {
      tx.run(
        `INSERT INTO quests (id, kind, name_key, rule, reward, active) VALUES (?, ?, ?, ?, ?, 1)
         ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, rule = excluded.rule, reward = excluded.reward, active = 1`,
        quest.id, quest.kind, `quest.${quest.id}`, JSON.stringify({ metric: quest.metric, target: quest.target }), JSON.stringify({ feathers: quest.reward })
      )
    }
    tx.run('UPDATE quests SET active = 0 WHERE id NOT IN (SELECT value FROM json_each(?))', JSON.stringify(questCatalog.map((quest) => quest.id)))
    for (const achievement of achievements) {
      tx.run(
        `INSERT INTO achievements (id, name_key, rule, reward) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET rule = excluded.rule, reward = excluded.reward`,
        achievement.id, `achievement.${achievement.id}`, JSON.stringify({ metric: achievement.metric, atLeast: achievement.atLeast }), JSON.stringify({ feathers: achievement.reward })
      )
    }
  })
}