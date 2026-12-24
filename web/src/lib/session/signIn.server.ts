import {
  PENDING_COOKIE,
  SESSION_COOKIE,
  expiredCookie,
  pendingCookie,
  readCookie,
  sessionCookie,
} from "./cookies.server"
import type { PendingSignIn } from "./loginServer.server"
import { NO_STORE } from "./noStore"
import {
  DEFAULT_RETURN_PATH,
  toReturnPath,
  withNotice,
  type SignInNotice,
} from "./returnPath"
import { seal, unseal } from "./sealing.server"
import type { SessionServices } from "./services.server"
import { UnavailableError } from "./unavailable"

// The two addresses of a sign-in, `/auth/sign-in` and `/auth/callback`. Both
// answer with a redirection only.

interface Pending extends PendingSignIn {
  returnTo: string
  isLong: boolean
  withApple: boolean
}

const redirectTo = (location: string, ...cookies: string[]) => {
  const headers = new Headers({
    ...NO_STORE,
    Location: location,
    "Referrer-Policy": "no-referrer",
  })
  for (const cookie of cookies) headers.append("Set-Cookie", cookie)
  return new Response(null, { status: 303, headers })
}

/** `work`, or back to the page with a word when a service does not answer. */
const orBack = (returnTo: string, work: () => Promise<Response>) =>
  work().catch((error: unknown) => {
    if (!(error instanceof UnavailableError)) throw error
    return redirectTo(
      withNotice(returnTo, "unavailable"),
      expiredCookie(PENDING_COOKIE),
    )
  })

/** Only a link of this site can ask for the long session. */
const isLongAsked = (request: Request, query: URLSearchParams) =>
  query.get("stay") === "1" &&
  request.headers.get("sec-fetch-site") !== "cross-site"

/** `?to=` the page to return to, `&lang=`, `&stay=1`, `&with=apple`. */
export function beginSignIn(
  request: Request,
  { sessions, loginServer, settings }: SessionServices,
): Promise<Response> {
  const query = new URL(request.url).searchParams
  const returnTo = toReturnPath(query.get("to"))
  const withApple = query.get("with") === "apple"
  return orBack(returnTo, async () => {
    // Before the student signs in for nothing.
    await sessions.check()
    const { url, pending } = await loginServer.begin({
      lang: query.get("lang") === "en" ? "en" : "fr",
      withApple,
    })
    const kept: Pending = {
      ...pending,
      returnTo: withNotice(returnTo),
      // Deleting an account never leaves a long session behind.
      isLong:
        isLongAsked(request, query) &&
        !returnTo.startsWith(DEFAULT_RETURN_PATH),
      withApple,
    }
    return redirectTo(
      url,
      pendingCookie(seal(settings.sealingKey, PENDING_COOKIE, kept)),
    )
  })
}

export function finishSignIn(
  request: Request,
  { sessions, loginServer, settings }: SessionServices,
): Promise<Response> {
  const { search, searchParams } = new URL(request.url)
  const sealed = readCookie(request, PENDING_COOKIE)
  const pending = sealed
    ? (unseal(settings.sealingKey, PENDING_COOKIE, sealed) as Pending | null)
    : null
  const returnTo = pending?.returnTo ?? DEFAULT_RETURN_PATH
  const back = (notice?: SignInNotice, ...cookies: string[]) =>
    redirectTo(
      withNotice(returnTo, notice),
      expiredCookie(PENDING_COOKIE),
      ...cookies,
    )

  return orBack(returnTo, async () => {
    // The student gave up. Nothing went wrong, so the page says nothing.
    if (searchParams.get("error") === "access_denied") return back()
    if (!pending || searchParams.get("state") !== pending.state)
      return back("failed")
    const signedIn = await loginServer.finish(search, pending)
    if (!signedIn) return back("failed")

    const currentId = readCookie(request, SESSION_COOKIE)
    if (pending.withApple) {
      const answer = await sessions.confirmWithApple(currentId, signedIn)
      if (answer === "otherPerson") return back("otherPerson")
      return back(answer === "signedOut" ? "failed" : undefined)
    }
    const id = await sessions.start(signedIn, pending.isLong, currentId)
    return back(undefined, sessionCookie(id, pending.isLong))
  })
}
