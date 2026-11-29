type Send = (event: string, data: unknown) => void

const clients = new Map<string, Set<Send>>()
const MAX_PER_USER = 5

export const roomFor = (userId: string): boolean => (clients.get(userId)?.size ?? 0) < MAX_PER_USER
export const isConnected = (userId: string): boolean => clients.has(userId)
export const connectedUsers = (): string[] => [...clients.keys()]

export function connect(userId: string, send: Send): (() => void) | null {
  const set = clients.get(userId) ?? new Set<Send>()
  if (set.size >= MAX_PER_USER) return null
  set.add(send)
  clients.set(userId, set)
  return () => {
    set.delete(send)
    if (set.size === 0 && clients.get(userId) === set) clients.delete(userId)
  }
}

export function publish(userIds: readonly string[], event: string, data: unknown): void {
  for (const id of userIds) for (const send of clients.get(id) ?? []) send(event, data)
}