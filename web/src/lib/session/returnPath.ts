import { isAccountOffered } from "@/lib/env"

/** The page that deletes an account; `/en` is under it. */
export const DELETION_PATH = "/account-deletion"

/**
 * Where a sign-in returns when it does not say, or names another site: the
 * calendar, which then says who is signed in. While the website offers no
 * account, only the deletion page says something of a sign-in.
 */
export const defaultReturnPath = () =>
  isAccountOffered() ? "/app?signedIn=1" : DELETION_PATH

const BASE = "https://own-site.invalid"

/** A path of this site, never the address of another one. */
export function toReturnPath(value: string | null): string {
  if (!value?.startsWith("/") || !URL.canParse(value, BASE))
    return defaultReturnPath()
  const { origin, pathname, search } = new URL(value, BASE)
  // `//` after a normalisation, as in `/.//example.test`, is another site too.
  const isOwn = origin === BASE && !/^\/(\/|auth\/)/.test(pathname)
  return isOwn ? `${pathname}${search}` : defaultReturnPath()
}

/** Why a sign-in came back without a session, for the page to say. */
export const SIGN_IN_NOTICES = [
  "failed",
  "unavailable",
  /** Apple answered for somebody else than the student of the session. */
  "otherPerson",
  /** The session that asked for Apple is over, or is somebody else's. */
  "changed",
] as const

export type SignInNotice = (typeof SIGN_IN_NOTICES)[number]

export function withNotice(path: string, notice?: SignInNotice): string {
  const { pathname, searchParams } = new URL(path, BASE)
  searchParams.delete("notice")
  if (notice) searchParams.set("notice", notice)
  const search = searchParams.toString()
  return search ? `${pathname}?${search}` : pathname
}
