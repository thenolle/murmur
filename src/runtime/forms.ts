import { redirectTo } from '../auth/http.ts'

export function formOutcome(back: string, run: () => string | void, codeOf: (error: unknown) => string | null): Response {
  try {
    const target = run()
    return redirectTo(typeof target === 'string' ? target : back, [], 303)
  } catch (error) {
    const code = codeOf(error)
    if (code === null) throw error
    return redirectTo(`${back}${back.includes('?') ? '&' : '?'}error=${code}`, [], 303)
  }
}

export const formOutcomeAsync = async (path: string, run: () => Promise<void>) => {
  try {
    await run()
    return formOutcome(path, () => undefined, codeOf)
  } catch (error) {
    return formOutcome(path, () => { throw error }, codeOf)
  }
}