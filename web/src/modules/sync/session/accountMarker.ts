import { isAccountOffered } from "@/lib/env"
import {
  readBrowserText,
  removeBrowserText,
} from "../../calendar/store/browserText"

// What a page reads at once when it starts, before any database. Without it no
// account was ever kept in this browser: nothing of the account is loaded, and
// the calendar opens as it always did.
//
// It only says to look, and its value means nothing. Which account is kept is in
// the browser's own database (`givenToAccount.ts`).

export const ACCOUNT_STORAGE_KEY = "tc_web_account_v1"

export const hasAccountSignal = () =>
  Boolean(readBrowserText(ACCOUNT_STORAGE_KEY))

/**
 * Written before anything of an account is. Each time it changes, the other
 * pages look again. Throws when the browser cannot save it.
 */
export const raiseSignal = () =>
  window.localStorage.setItem(ACCOUNT_STORAGE_KEY, crypto.randomUUID())

export const dropSignal = () => removeBrowserText(ACCOUNT_STORAGE_KEY)

/** In the address of the page that the sign-in page sends back to. */
export const SIGNED_IN_PARAMETER = "signedIn"

/** The student just signed in: nobody knows yet whose calendar comes. */
export const isBackFromSignIn = () =>
  isAccountOffered() &&
  new URLSearchParams(window.location.search).has(SIGNED_IN_PARAMETER)
