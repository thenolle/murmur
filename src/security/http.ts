export function withHeaders(response: Response, apply: (headers: Headers) => void): Response {
  try {
    apply(response.headers)
    return response
  } catch {
    const copy = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: new Headers(response.headers)
    })
    apply(copy.headers)
    return copy
  }
}