import { SIGN_IN_NOTICES } from "@/lib/session/returnPath"
import type { SignInMethod } from "./accountSource"

// A sign-in leaves this page and comes back to it. These marks in the address say
// from what, once: a page that is loaded again finds them no more.

type Mark = "signedIn" | "appleConfirmed" | "signOut" | "choice"
const NOTICE = "notice"

export type Return = {
  from: Mark
  /** Why nothing came of it. Null also when the student gave up. */
  problem: "failed" | "unavailable" | "otherPerson" | null
}

/** Reads the marks of this page, and takes them away. */
export function takeReturn(): Return | null {
  const url = new URL(window.location.href)
  const marks: readonly Mark[] = [
    "signedIn",
    "appleConfirmed",
    "signOut",
    "choice",
  ]
  const from = marks.find((mark) => url.searchParams.has(mark))
  if (!from) return null
  const notice = SIGN_IN_NOTICES.find(
    (one) => one === url.searchParams.get(NOTICE),
  )
  for (const name of [...marks, NOTICE]) url.searchParams.delete(name)
  window.history.replaceState(window.history.state, "", url)
  return {
    from,
    problem: !notice ? null : notice === "changed" ? "failed" : notice,
  }
}

const hrefWith = (mark: Mark) => {
  const back = new URL(window.location.href)
  back.searchParams.set(mark, "1")
  return `${back.pathname}${back.search}`
}

const signInHref = (from: Mark, query: Record<string, string>) =>
  `/auth/sign-in?${new URLSearchParams({ ...query, to: hrefWith(from) })}`

/** This page, loaded again to choose how to sign in. */
export const hrefToChoice = () => hrefWith("choice")

export const hrefToSignIn = (
  method: SignInMethod,
  { stay, lang }: { stay: string | null; lang: string },
) =>
  signInHref("signedIn", {
    lang: lang.startsWith("en") ? "en" : "fr",
    method,
    ...(stay && { stay }),
  })

/** `signIn` is the one that the page shows: another tab may have changed it. */
export const hrefToApple = (signIn: string) =>
  signInHref("appleConfirmed", { with: "apple", session: signIn })
