import {
  readBrowserText,
  removeBrowserText,
} from "../../calendar/store/browserText"

// What tells the pages of this browser that an account is kept here. Read at
// once when a page starts, so without an account nothing else is loaded. Never
// written when the student did not ask to stay signed in.

export const ACCOUNT_STORAGE_KEY = "tc_web_account_v1"

/** What becomes of the data that this browser held before the account. */
export type BeforeAccount = "erase" | "putBack"

export type AccountMarker = {
  /** The account's data, null when no account is kept here. */
  account: {
    database: string
    /** Since when the data of before is set aside. */
    since: string
    isAsideErased?: boolean
    /** The student signs out, and a page has to finish it. */
    leaving?: BeforeAccount
  } | null
  /** Databases to delete: a sleeping tab can hold one open for days. */
  leftovers: string[]
}

export function readAccountMarker(): AccountMarker | null {
  const text = readBrowserText(ACCOUNT_STORAGE_KEY)
  if (!text) return null
  try {
    const { account, leftovers } = JSON.parse(text) as Partial<AccountMarker>
    return {
      account: account?.database ? account : null,
      leftovers: Array.isArray(leftovers) ? leftovers : [],
    }
  } catch {
    return null
  }
}

/** Throws when the browser cannot save it. */
export function writeAccountMarker(marker: AccountMarker) {
  if (marker.account || marker.leftovers.length > 0)
    window.localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(marker))
  else removeBrowserText(ACCOUNT_STORAGE_KEY)
}

/** The database that a page of this browser shows, null without an account. */
export const readAccountDatabase = () => {
  const account = readAccountMarker()?.account
  return account && !account.leaving ? account.database : null
}
