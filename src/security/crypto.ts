const encoder = new TextEncoder()

export function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}

export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))
}

export function sha256Hex(value: string): string {
  return new Bun.CryptoHasher('sha256').update(value).digest('hex')
}

export function hmacHex(key: string, data: string): string {
  return new Bun.CryptoHasher('sha256', key).update(data).digest('hex')
}

export function safeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a)
  const y = encoder.encode(b)
  let diff = x.length ^ y.length
  const length = Math.max(x.length, y.length)
  for (let i = 0; i < length; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

export interface Keys {
  readonly csrf: string
  readonly ip: string
  readonly identity: string
}

export function createKeys(secret: string, identitySecret: string): Keys {
  return {
    csrf: hmacHex(secret, 'murmur:csrf'),
    ip: hmacHex(secret, 'murmur:ip'),
    identity: identitySecret
  }
}

export function hashIp(keys: Keys, ip: string): string {
  return hmacHex(keys.ip, ip).slice(0, 32)
}