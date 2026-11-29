type Level = 'debug' | 'info' | 'warn' | 'error'

const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export interface Logger {
  debug(message: string, fields?: Record<string, unknown>): void
  info(message: string, fields?: Record<string, unknown>): void
  warn(message: string, fields?: Record<string, unknown>): void
  error(message: string, fields?: Record<string, unknown>): void
  child(bindings: Record<string, unknown>): Logger
}

function serialize(value: unknown): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message, stack: value.stack }
  return value
}

export function createLogger(minimum: Level, pretty: boolean, bindings: Record<string, unknown> = {}): Logger {
  const write = (level: Level, message: string, fields: Record<string, unknown> = {}): void => {
    if (order[level] < order[minimum]) return
    const entry: Record<string, unknown> = { time: new Date().toISOString(), level, message, ...bindings }
    for (const [key, value] of Object.entries(fields)) entry[key] = serialize(value)
    const sink = level === 'error' || level === 'warn' ? console.error : console.log
    if (pretty) {
      const { time, level: lvl, message: msg, ...rest } = entry
      const extra = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : ''
      sink(`${String(time).slice(11, 23)} ${String(lvl).toUpperCase().padEnd(5)} ${String(msg)}${extra}`)
      return
    }
    sink(JSON.stringify(entry))
  }
  return {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
    child: (extra) => createLogger(minimum, pretty, { ...bindings, ...extra })
  }
}