import { redirectTo } from '../auth/http.ts'

type CodeOf = (error: unknown) => string | null

function failure(back: string, error: unknown, codeOf: CodeOf): Response {
  const code = codeOf(error)
  if (code === null) throw error
  return redirectTo(`${back}${back.includes('?') ? '&' : '?'}error=${code}`, [], 303)
}

export function formOutcome(back: string, run: () => string | void, codeOf: CodeOf): Response {
  try {
    const target = run()
    return redirectTo(typeof target === 'string' ? target : back, [], 303)
  } catch (error) {
    return failure(back, error, codeOf)
  }
}

export async function formOutcomeAsync(back: string, run: () => Promise<string | void>, codeOf: CodeOf): Promise<Response> {
  try {
    const target = await run()
    return redirectTo(typeof target === 'string' ? target : back, [], 303)
  } catch (error) {
    return failure(back, error, codeOf)
  }
}