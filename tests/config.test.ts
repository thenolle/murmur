import { describe, expect, test } from 'bun:test'
import { ConfigError, loadConfig } from '../src/runtime/config.ts'

const production = {
  MURMUR_ORIGIN: 'https://murmur.example',
  MURMUR_SECRET: 's'.repeat(40),
  MURMUR_IDENTITY_SECRET: 'i'.repeat(40),
  GOOGLE_CLIENT_ID: 'id',
  GOOGLE_CLIENT_SECRET: 'secret',
  MURMUR_ADMIN_EMAIL: 'admin@example.test'
}

describe('loadConfig', () => {
  test('defaults to production with safe values', () => {
    const config = loadConfig(production)
    expect(config.env).toBe('production')
    expect(config.port).toBe(3000)
    expect(config.logLevel).toBe('info')
    expect(config.auth.google?.clientId).toBe('id')
    expect(config.auth.redirectUri).toBe('https://murmur.example/auth/google/callback')
  })

  test('production lists every missing secret', () => {
    try {
      loadConfig({ MURMUR_ORIGIN: 'https://murmur.example' })
      throw new Error('expected failure')
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      expect((error as ConfigError).problems.length).toBe(4)
    }
  })

  test('development falls back to dev-only secrets and no Google', () => {
    const config = loadConfig({ NODE_ENV: 'development' })
    expect(config.development).toBe(true)
    expect(config.logLevel).toBe('debug')
    expect(config.auth.google).toBeNull()
    expect(config.auth.secret.length).toBeGreaterThanOrEqual(32)
  })

  test('collects every problem', () => {
    try {
      loadConfig({ NODE_ENV: 'development', PORT: 'abc', LOG_LEVEL: 'loud', MURMUR_ORIGIN: 'nope' })
      throw new Error('expected failure')
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError)
      expect((error as ConfigError).problems.length).toBe(3)
    }
  })

  test('production rejects http origins', () => {
    expect(() => loadConfig({ ...production, MURMUR_ORIGIN: 'http://murmur.example' })).toThrow(ConfigError)
  })

  test('rejects short secrets and half-configured Google', () => {
    expect(() => loadConfig({ NODE_ENV: 'development', MURMUR_SECRET: 'short' })).toThrow(ConfigError)
    expect(() => loadConfig({ NODE_ENV: 'development', GOOGLE_CLIENT_ID: 'only-id' })).toThrow(ConfigError)
  })
})