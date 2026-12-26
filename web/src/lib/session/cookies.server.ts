import { fingerprint } from "./sealing.server"
import { PERSON_COOKIE, findSignedIn, writeSignedIn } from "./signedIn"

// The website sets no other cookie than these and `__Host-tc_person`
// (`signedIn.ts`), and none for a visitor who does not sign in.

export const SESSION_COOKIE = "__Host-tc_session"
export const PENDING_COOKIE = "__Host-tc_signing_in"
/** Apart, so that a sign-in in another tab does not write over it. */
export const PENDING_APPLE_COOKIE = "__Host-tc_asking_apple"

export const readCookie = (request: Request, name: string): string | null => {
  const pairs = (request.headers.get("cookie") ?? "").split(/;\s*/)
  const pair = pairs.find((text) => text.startsWith(`${name}=`))
  return pair?.slice(name.length + 1) || null
}

/** `__Host-`: only this site can set it, and only over https. */
const cookie = (name: string, value: string, maxAge?: number) =>
  [
    `${name}=${value}`,
    "Path=/",
    ...(name === PERSON_COOKIE ? [] : ["HttpOnly"]),
    "Secure",
    "SameSite=Lax",
    ...(maxAge === undefined ? [] : [`Max-Age=${maxAge}`]),
  ].join("; ")

/** The longest that browsers accept. The server ends a session much sooner. */
const LONG_COOKIE = 400 * 24 * 3600
/** In seconds. */
export const PENDING_TIME = 3600

/**
 * Both cookies of a session: always set, and cleared, in the same answer.
 * Without `isLong`, they end with the browser.
 */
export const sessionCookies = (id: string, person: string, isLong: boolean) => {
  const maxAge = isLong ? LONG_COOKIE : undefined
  const signedIn = writeSignedIn({ person, signIn: fingerprint(id), isLong })
  // The session comes last: a request between the two would end it.
  return [
    cookie(PERSON_COOKIE, signedIn, maxAge),
    cookie(SESSION_COOKIE, id, maxAge),
  ]
}

export const pendingCookie = (name: string, value: string) =>
  cookie(name, value, PENDING_TIME)

export const expiredCookie = (name: string) => cookie(name, "", 0)

export const expiredSessionCookies = () => [
  expiredCookie(SESSION_COOKIE),
  expiredCookie(PERSON_COOKIE),
]

/**
 * Only the answer to a page that loads takes the two cookies away. Any other one
 * can come after the next sign-in of this browser, and would end that one.
 */
export const isPageLoad = (request: Request) =>
  request.headers.get("sec-fetch-mode") === "navigate"

/** With the cookie that the page reads, or without it. */
const readSessionCookie = (request: Request) => {
  const id = readCookie(request, SESSION_COOKIE)
  const signedIn = findSignedIn(request.headers.get("cookie") ?? "")
  return { id, isLeft: id !== null && signedIn?.signIn !== fingerprint(id) }
}

/**
 * The id of the session of this request. A page signs out by removing the
 * cookie that it can read, also without network: from then on, the session
 * opens nothing.
 */
export const readSessionId = (request: Request): string | null => {
  const { id, isLeft } = readSessionCookie(request)
  return isLeft ? null : id
}

/** The session that this browser left, and that our server may not know. */
export const readLeftSession = (request: Request): string | null => {
  const { id, isLeft } = readSessionCookie(request)
  return isLeft ? id : null
}
