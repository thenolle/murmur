import { join } from 'node:path'

type Environment = 'development' | 'production'

interface AuthConfig {
  readonly secret: string
  readonly identitySecret: string
  readonly adminEmail: string | null
  readonly redirectUri: string
  readonly google: { readonly clientId: string; readonly clientSecret: string } | null
}

export interface Config {
  readonly env: Environment
  readonly development: boolean
  readonly port: number
  readonly origin: string
  readonly trustProxy: boolean
  readonly dataDir: string
  readonly databasePath: string
  readonly backupDir: string
  readonly backupKeep: number
  readonly backupIntervalHours: number
  readonly clientDir: string
  readonly logLevel: 'debug' | 'info' | 'warn' | 'error'
  readonly auth: AuthConfig
  readonly vapid: { readonly publicKey: string; readonly privateKey: string; readonly subject: string } | null
  readonly artDir: string
  readonly mediaDir: string
}

export class ConfigError extends Error {
  readonly problems: readonly string[]

  constructor(problems: readonly string[]) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`)
    this.name = 'ConfigError'
    this.problems = problems
  }
}

const levels = ['debug', 'info', 'warn', 'error'] as const
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function positiveInteger(name: string, raw: string, problems: string[]): number {
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) problems.push(`${name} must be a positive integer, got "${raw}"`)
  return value
}

function secret(name: string, raw: string | undefined, env: Environment, problems: string[]): string {
  if (raw === undefined || raw === '') {
    if (env === 'development') return `development-only-secret-never-use-in-production:${name}`
    problems.push(`${name} is required in production`)
    return ''
  }
  if (raw.length < 32) problems.push(`${name} must be at least 32 characters`)
  return raw
}

export function loadConfig(source: Record<string, string | undefined> = Bun.env): Config {
  const problems: string[] = []
  const env: Environment = source.NODE_ENV === 'development' ? 'development' : 'production'
  const rawPort = source.PORT ?? '3000'
  const port = Number(rawPort)
  if (!Number.isInteger(port) || port < 0 || port > 65535) problems.push(`PORT must be an integer from 0 to 65535, got "${rawPort}"`)

  const origin = (source.MURMUR_ORIGIN ?? `http://localhost:${rawPort}`).replace(/\/+$/, '')
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') problems.push('MURMUR_ORIGIN must use http or https')
    if (env === 'production' && url.protocol !== 'https:') problems.push('MURMUR_ORIGIN must use https in production')
  } catch {
    problems.push(`MURMUR_ORIGIN is not a valid URL: "${origin}"`)
  }

  const rawLevel = source.LOG_LEVEL ?? (env === 'development' ? 'debug' : 'info')
  const logLevel = levels.find((level) => level === rawLevel)
  if (!logLevel) problems.push(`LOG_LEVEL must be one of ${levels.join(', ')}, got "${rawLevel}"`)

  const backupKeep = positiveInteger('MURMUR_BACKUP_KEEP', source.MURMUR_BACKUP_KEEP ?? '14', problems)
  const backupIntervalHours = positiveInteger('MURMUR_BACKUP_HOURS', source.MURMUR_BACKUP_HOURS ?? '6', problems)

  const clientId = source.GOOGLE_CLIENT_ID
  const clientSecret = source.GOOGLE_CLIENT_SECRET
  let google: AuthConfig['google'] = null
  if (clientId || clientSecret) {
    if (!clientId || !clientSecret) problems.push('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together')
    else google = { clientId, clientSecret }
  } else if (env === 'production') {
    problems.push('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production')
  }

  const adminEmail = source.MURMUR_ADMIN_EMAIL?.trim() || null
  if (adminEmail !== null && !emailPattern.test(adminEmail)) problems.push('MURMUR_ADMIN_EMAIL is not a valid email address')
  if (adminEmail === null && env === 'production') problems.push('MURMUR_ADMIN_EMAIL is required in production')

  const vapidPublic = source.MURMUR_VAPID_PUBLIC?.trim()
  const vapidPrivate = source.MURMUR_VAPID_PRIVATE?.trim()
  let vapid: Config['vapid'] = null
  if (vapidPublic || vapidPrivate) {
    if (!vapidPublic || !vapidPrivate) problems.push('MURMUR_VAPID_PUBLIC and MURMUR_VAPID_PRIVATE must be set together')
    else vapid = { publicKey: vapidPublic, privateKey: vapidPrivate, subject: source.MURMUR_VAPID_SUBJECT?.trim() || `mailto:${adminEmail ?? 'admin@localhost'}` }
  }

  const auth: AuthConfig = {
    secret: secret('MURMUR_SECRET', source.MURMUR_SECRET, env, problems),
    identitySecret: secret('MURMUR_IDENTITY_SECRET', source.MURMUR_IDENTITY_SECRET, env, problems),
    adminEmail,
    redirectUri: `${origin}/auth/google/callback`,
    google
  }

  if (problems.length > 0 || !logLevel) throw new ConfigError(problems)

  const dataDir = source.MURMUR_DATA_DIR ?? 'data'
  return {
    env,
    development: env === 'development',
    port,
    origin,
    trustProxy: source.MURMUR_TRUST_PROXY === 'true',
    dataDir,
    databasePath: join(dataDir, 'murmur.db'),
    backupDir: join(dataDir, 'backups'),
    backupKeep,
    backupIntervalHours,
    clientDir: source.GAMBREL_CLIENT_DIR ?? 'dist/client',
    artDir: source.MURMUR_ART_DIR ?? 'assets',
    mediaDir: source.MURMUR_MEDIA_DIR ?? join(dataDir, 'media'),
    logLevel,
    auth,
    vapid
  }
}