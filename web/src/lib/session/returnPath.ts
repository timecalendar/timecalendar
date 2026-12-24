/** Where a sign-in returns when it does not say, or names another site. */
export const DEFAULT_RETURN_PATH = "/account-deletion"

const BASE = "https://own-site.invalid"

/** A path of this site, never the address of another one. */
export function toReturnPath(value: string | null): string {
  if (!value?.startsWith("/") || !URL.canParse(value, BASE))
    return DEFAULT_RETURN_PATH
  const { origin, pathname, search } = new URL(value, BASE)
  // `//` after a normalisation, as in `/.//example.test`, is another site too.
  const isOwn = origin === BASE && !/^\/(\/|auth\/)/.test(pathname)
  return isOwn ? `${pathname}${search}` : DEFAULT_RETURN_PATH
}

/** Why a sign-in came back without a session, for the page to say. */
export const SIGN_IN_NOTICES = ["failed", "unavailable", "otherPerson"] as const

export type SignInNotice = (typeof SIGN_IN_NOTICES)[number]

export function withNotice(path: string, notice?: SignInNotice): string {
  const { pathname, searchParams } = new URL(path, BASE)
  searchParams.delete("notice")
  if (notice) searchParams.set("notice", notice)
  const search = searchParams.toString()
  return search ? `${pathname}?${search}` : pathname
}
