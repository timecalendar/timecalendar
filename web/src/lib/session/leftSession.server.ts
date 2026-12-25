import {
  SESSION_COOKIE,
  expiredSessionCookies,
  readLeftSession,
} from "./cookies.server"
import type { SessionServices } from "./services.server"
import { UnavailableError } from "./unavailable"

/**
 * Answers a request, and first ends the session that its browser left. When
 * Redis is away, the next request tries again: nothing reads this session.
 *
 * Only a page that loads takes the two cookies away. Any other answer can come
 * after the next sign-in of this browser, and would sign that student out.
 */
export async function answerWithoutLeftSession(
  request: Request,
  getServices: () => SessionServices | null,
  answer: () => Promise<Response>,
): Promise<Response> {
  const id = readLeftSession(request)
  const services = id ? getServices() : null
  if (!id || !services) return answer()
  const [response, isEnded] = await Promise.all([
    answer(),
    services.sessions.end(id).catch((error: unknown) => {
      if (error instanceof UnavailableError) return false
      throw error
    }),
  ])
  // Somebody signed in with this very request: these are their cookies.
  const isSignIn = response.headers
    .getSetCookie()
    .some((line) => line.startsWith(`${SESSION_COOKIE}=`))
  const isPage = request.headers.get("sec-fetch-mode") === "navigate"
  if (isEnded && isPage && !isSignIn)
    for (const line of expiredSessionCookies())
      response.headers.append("Set-Cookie", line)
  return response
}
