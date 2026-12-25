import { isAccountOffered } from "@/lib/env"
import {
  findSignedIn,
  PERSON_COOKIE,
  type SignedIn,
} from "@/lib/session/signedIn"
import {
  readBrowserText,
  removeBrowserText,
} from "../../calendar/store/browserText"
import { hasLocks } from "./withLock"

// The two facts that a page reads at once, without network: whether to look for
// an account kept here, and who is signed in. Without both nothing of the
// account is loaded, and the calendar opens as it always did.
//
// The first one only says to look, and its value means nothing. Which account is
// kept is in the browser's own database (`givenToAccount.ts`).

export const ACCOUNT_STORAGE_KEY = "tc_web_account_v1"

export const hasAccountSignal = () =>
  Boolean(readBrowserText(ACCOUNT_STORAGE_KEY))

/** Throws when the browser cannot tell. */
export const isSureOfNoSignal = () =>
  !window.localStorage.getItem(ACCOUNT_STORAGE_KEY)

/**
 * Written before anything of an account is. Each time it changes, the other
 * pages look again. Throws when the browser cannot save it.
 */
export const raiseSignal = () =>
  window.localStorage.setItem(ACCOUNT_STORAGE_KEY, crypto.randomUUID())

export const dropSignal = () => removeBrowserText(ACCOUNT_STORAGE_KEY)

/**
 * Who is signed in to this browser now. Nobody where no account can open: while
 * none is offered, only a browser that keeps one looks at the cookie.
 */
export const readSignedIn = (): SignedIn | null =>
  (isAccountOffered() || hasAccountSignal()) && hasLocks()
    ? findSignedIn(document.cookie)
    : null

/**
 * Signs out of this browser, unless another sign-in took the place of `signIn`.
 * Our server ends the session that comes to it without this cookie. Resolves to
 * whether `signIn` is gone: a browser can refuse, with or without an error.
 */
export function removeSignedIn(signIn: SignedIn["signIn"]): boolean {
  const isThere = () => findSignedIn(document.cookie)?.signIn === signIn
  try {
    if (isThere())
      document.cookie = `${PERSON_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`
    return !isThere()
  } catch {
    return false
  }
}
