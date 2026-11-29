import { connect, roomFor } from './hub.ts'

export function openStream(userId: string, signal: AbortSignal, initial: readonly [string, unknown][], heartbeatMs = 5000): Response | null {
  if (!roomFor(userId)) return null
  const encoder = new TextEncoder()
  let stop = (): void => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string): void => {
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          stop()
        }
      }
      const frame = (event: string, data: unknown): void => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      const disconnect = connect(userId, frame)
      const timer = setInterval(() => write(': ping\n\n'), heartbeatMs)
      stop = () => {
        clearInterval(timer)
        disconnect?.()
        try {
          controller.close()
        } catch {
          return
        }
      }
      if (disconnect === null) return stop()
      signal.addEventListener('abort', stop, { once: true })
      write('retry: 3000\n\n')
      for (const [event, data] of initial) frame(event, data)
    },
    cancel() {
      stop()
    }
  })
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }
  })
}