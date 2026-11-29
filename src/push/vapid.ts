import type { Config } from '../runtime/config.ts'

type Vapid = NonNullable<Config['vapid']>

const encode = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')
const decode = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'base64url'))

export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  return { publicKey: encode(new Uint8Array([4, ...decode(jwk.x ?? ''), ...decode(jwk.y ?? '')])), privateKey: jwk.d ?? '' }
}

export async function vapidHeader(endpoint: string, vapid: Vapid, now: number = Date.now()): Promise<string> {
  const point = decode(vapid.publicKey)
  const key = await crypto.subtle.importKey(
    'jwk', { kty: 'EC', crv: 'P-256', x: encode(point.slice(1, 33)), y: encode(point.slice(33, 65)), d: vapid.privateKey },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']
  )
  const part = (value: unknown): string => encode(new TextEncoder().encode(JSON.stringify(value)))
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: vapid.subject })}`
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned))
  return `vapid t=${unsigned}.${encode(new Uint8Array(signature))}, k=${vapid.publicKey}`
}