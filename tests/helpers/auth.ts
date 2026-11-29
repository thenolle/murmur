import { loadConfig } from '../../src/runtime/config.ts'

export const config = loadConfig({
  NODE_ENV: 'development',
  MURMUR_ORIGIN: 'http://localhost:3000',
  MURMUR_SECRET: 's'.repeat(40),
  MURMUR_IDENTITY_SECRET: 'i'.repeat(40),
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  MURMUR_ADMIN_EMAIL: 'admin@example.test',
  vapid: undefined
})

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}

export function fakeIdToken(claims: Record<string, unknown>): string {
  return `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`
}

export function validClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: 'https://accounts.google.com',
    aud: 'client-id',
    sub: 'google-sub-1',
    email: 'admin@example.test',
    email_verified: true,
    nonce: 'nonce-1',
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides
  }
}