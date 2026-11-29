import { AppError } from '../runtime/errors.ts'

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'

export type Fetcher = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export interface GoogleClaims {
  readonly sub: string
  readonly email: string
  readonly emailVerified: boolean
}

export function pkceChallenge(verifier: string): string {
  return new Bun.CryptoHasher('sha256').update(verifier).digest('base64url')
}

export function buildAuthorizationUrl(
  clientId: string,
  redirectUri: string,
  params: { state: string; nonce: string; verifier: string }
): string {
  const url = new URL(AUTH_URL)
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email',
    state: params.state,
    nonce: params.nonce,
    code_challenge: pkceChallenge(params.verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account'
  }).toString()
  return url.toString()
}

export async function exchangeCode(
  google: { clientId: string; clientSecret: string },
  redirectUri: string,
  code: string,
  verifier: string,
  doFetch: Fetcher
): Promise<string> {
  const response = await doFetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: verifier
    }),
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new AppError('unavailable', `Google sign-in failed (status ${response.status}). Please try again.`)
  const payload = (await response.json()) as { id_token?: unknown }
  if (typeof payload.id_token !== 'string') throw new AppError('unavailable', 'Google did not return an identity token')
  return payload.id_token
}

function invalid(reason: string): never {
  throw new AppError('bad_request', `Google sign-in could not be verified (${reason})`)
}

export function parseIdToken(idToken: string, clientId: string, nonce: string, nowMs: number): GoogleClaims {
  const parts = idToken.split('.')
  if (parts.length !== 3) invalid('malformed token')
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(Buffer.from(parts[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>
  } catch {
    return invalid('unreadable token')
  }
  const issuer = payload.iss
  if (issuer !== 'https://accounts.google.com' && issuer !== 'accounts.google.com') invalid('issuer')
  const audience = payload.aud
  const audiences = Array.isArray(audience) ? audience : [audience]
  if (!audiences.includes(clientId)) invalid('audience')
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= nowMs) invalid('expired')
  if (payload.nonce !== nonce) invalid('nonce')
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) invalid('subject')
  if (typeof payload.email !== 'string' || payload.email.length === 0) invalid('email')
  const verified = payload.email_verified === true || payload.email_verified === 'true'
  if (!verified) invalid('email not verified')
  return { sub: payload.sub, email: payload.email, emailVerified: true }
}