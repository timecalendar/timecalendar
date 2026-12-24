// The website sets no other cookie, and none for a visitor who does not sign in.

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
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    ...(maxAge === undefined ? [] : [`Max-Age=${maxAge}`]),
  ].join("; ")

/** The longest that browsers accept. The server ends a session much sooner. */
const LONG_COOKIE = 400 * 24 * 3600
/** In seconds. */
export const PENDING_TIME = 3600

/** Without `isLong`, the cookie ends with the browser. */
export const sessionCookie = (id: string, isLong: boolean) =>
  cookie(SESSION_COOKIE, id, isLong ? LONG_COOKIE : undefined)

export const pendingCookie = (name: string, value: string) =>
  cookie(name, value, PENDING_TIME)

export const expiredCookie = (name: string) => cookie(name, "", 0)
