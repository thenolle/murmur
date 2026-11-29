export function clientIp(request: Request, trustProxy: boolean): string {
  if (!trustProxy) return 'direct'
  const forwarded = request.headers.get('x-forwarded-for')
  if (!forwarded) return 'unknown'
  const last = forwarded.split(',').at(-1)?.trim()
  return last && last.length <= 64 ? last : 'unknown'
}