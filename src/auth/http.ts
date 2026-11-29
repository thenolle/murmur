export function redirectTo(location: string, cookies: readonly string[] = [], status = 302): Response {
  const headers = new Headers({ location })
  for (const cookie of cookies) headers.append('set-cookie', cookie)
  return new Response(null, { status, headers })
}

export function safeReturnTo(value: string | null): string {
  if (!value || value.length > 512) return '/'
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  if (/[\u0000-\u001f]/.test(value)) return '/'
  return value
}