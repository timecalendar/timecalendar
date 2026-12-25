import { isAccountOffered } from "@/lib/env"
import {
  PENDING_APPLE_COOKIE,
  PENDING_COOKIE,
  PENDING_TIME,
  expiredCookie,
  pendingCookie,
  readCookie,
  readSessionId,
  sessionCookies,
} from "./cookies.server"
import type { PendingSignIn, Provider } from "./loginServer.server"
import { NO_STORE } from "./noStore"
import {
  DELETION_PATH,
  defaultReturnPath,
  toReturnPath,
  withNotice,
  type SignInNotice,
} from "./returnPath"
import { fingerprint, seal, unseal } from "./sealing.server"
import type { SessionServices } from "./services.server"
import { isPerson } from "./signedIn"
import { UnavailableError } from "./unavailable"

// The two addresses of a sign-in, `/auth/sign-in` and `/auth/callback`. Both
// answer with a redirection only.

interface Pending extends PendingSignIn {
  /** Until when the answer can come, in milliseconds since 1970. */
  until: number
  returnTo: string
  isLong: boolean
  /** The long session is for this person alone. `null`: for whoever signs in. */
  longFor: string | null
  /** The button that the student pressed. `null`: an email address. */
  provider: Provider | null
  /** The session that asks for the step with Apple. `null` for a sign-in. */
  session: string | null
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

type Back = (notice?: SignInNotice, ...cookies: string[]) => Response

/** `work`, or back to the page with a word when a service does not answer. */
const orBack = (back: Back, work: () => Promise<Response>) =>
  work().catch((error: unknown) => {
    if (!(error instanceof UnavailableError)) throw error
    return back("unavailable")
  })

const NOT_LONG = { isLong: false, longFor: null }

/**
 * `1` when the student ticked the box, or the person who ticked it before: the
 * next one at this computer did not. Only a link of this site can ask for it. A
 * link in a mail or a chat says `none`, and an old browser says nothing.
 */
const readStay = (request: Request, query: URLSearchParams) => {
  const stay = query.get("stay") ?? ""
  if (request.headers.get("sec-fetch-site") !== "same-origin") return NOT_LONG
  if (stay === "1") return { isLong: true, longFor: null }
  return isPerson(stay) ? { isLong: true, longFor: stay } : NOT_LONG
}

/**
 * `?to=` the page to return to, `&lang=`, `&stay=1` or `&stay=<person>`, and
 * `&method=google` or `apple` to go to them without the login page. `&with=apple&session=`
 * confirms with Apple the student of that session, the one the page shows.
 */
export function beginSignIn(
  request: Request,
  { sessions, loginServer, settings, now }: SessionServices,
): Promise<Response> {
  const query = new URL(request.url).searchParams
  const returnTo = toReturnPath(query.get("to"))
  const withApple = query.get("with") === "apple"
  const method = withApple ? "apple" : query.get("method")
  const provider = method === "google" || method === "apple" ? method : null
  const back: Back = (notice) => redirectTo(withNotice(returnTo, notice))

  return orBack(back, async () => {
    // Before the student signs in for nothing.
    await sessions.check()
    const id = withApple ? readSessionId(request) : null
    const session = id && (await sessions.read(id)) ? fingerprint(id) : null
    // A tab that stayed open asks for the student it still shows.
    if (withApple && (!session || session !== query.get("session")))
      return back("changed")
    const { url, pending } = await loginServer.begin({
      lang: query.get("lang") === "en" ? "en" : "fr",
      provider,
    })
    const kept: Pending = {
      ...pending,
      until: now() + PENDING_TIME * 1000,
      returnTo: withNotice(returnTo),
      // Deleting an account never leaves a long session behind.
      ...(returnTo.startsWith(DELETION_PATH)
        ? NOT_LONG
        : readStay(request, query)),
      provider,
      session,
    }
    const cookie = withApple ? PENDING_APPLE_COOKIE : PENDING_COOKIE
    return redirectTo(
      url,
      pendingCookie(cookie, seal(settings.sealingKey, cookie, kept)),
    )
  })
}

/**
 * An answer that no sign-in waits for: it took too long, or the student went
 * back to the login page and signed in twice. With a session nothing failed: the
 * calendar says whose it is, as another person may have signed in just now.
 */
function finishUnknown(
  sessions: SessionServices["sessions"],
  id: string | null,
  hasGivenUp: boolean,
  returnTo = defaultReturnPath(),
) {
  const back: Back = (notice) => redirectTo(withNotice(returnTo, notice))
  return orBack(back, async () =>
    isAccountOffered() && id && (await sessions.read(id))
      ? redirectTo(defaultReturnPath())
      : back(hasGivenUp ? undefined : "failed"),
  )
}

export function finishSignIn(
  request: Request,
  { sessions, loginServer, settings, now }: SessionServices,
): Promise<Response> {
  const { search, searchParams } = new URL(request.url)
  const id = readSessionId(request)
  const session = id && fingerprint(id)
  const begun = [PENDING_COOKIE, PENDING_APPLE_COOKIE].flatMap((cookie) => {
    const sealed = readCookie(request, cookie)
    const pending = sealed
      ? (unseal(settings.sealingKey, cookie, sealed) as Pending | null)
      : null
    if (!pending) return []
    // Whoever asked Apple is gone: this confirmation serves nobody any more.
    const isLost = pending.session !== null && pending.session !== session
    return [{ ...pending, cookie, isLost }]
  })
  const waiting = begun.filter(({ until }) => until > now())
  const answered = waiting.find(
    ({ state }) => state === searchParams.get("state"),
  )
  // When the next student signs in during the step with Apple, the login server
  // sends the first one back with the `state` of the next one.
  const pending = answered ?? waiting.find(({ isLost }) => isLost)
  // The student gave up. Nothing went wrong, so the page says nothing.
  const hasGivenUp = searchParams.get("error") === "access_denied"
  // What waits belongs to another tab: its cookie stays.
  if (!pending)
    return finishUnknown(sessions, id, hasGivenUp, begun[0]?.returnTo)
  const back: Back = (notice, ...cookies) =>
    redirectTo(
      withNotice(pending.returnTo, notice),
      expiredCookie(pending.cookie),
      ...cookies,
    )
  if (!answered) return Promise.resolve(back("changed"))

  return orBack(back, async () => {
    const lost = answered.isLost ? "changed" : undefined
    if (hasGivenUp) return back(lost)
    const signedIn = await loginServer.finish(search, answered)
    if (!signedIn) return back(lost ?? "failed")

    if (answered.session) {
      const answer = await sessions.confirmWithApple(
        answered.isLost ? null : id,
        signedIn,
      )
      return back(answer === "confirmed" ? undefined : answer)
    }
    const isLong =
      answered.isLong &&
      (!answered.longFor || answered.longFor === signedIn.person)
    const newId = await sessions.start(
      { ...signedIn, method: signedIn.method ?? answered.provider },
      isLong,
      id,
    )
    return back(undefined, ...sessionCookies(newId, signedIn.person, isLong))
  })
}
