import {
  readBrowserText,
  removeBrowserText,
} from "../../calendar/store/browserText"

// What tells the pages of this browser that an account is kept here. Read at
// once when a page starts, so without an account nothing else is loaded. Never
// written when the student did not ask to stay signed in.
//
// It only says where to look: whether an account is still there, and how it
// ended, is in the account's own database.

export const ACCOUNT_STORAGE_KEY = "tc_web_account_v1"

/** An account whose data is in this browser. */
export type KeptAccount = {
  database: string
  /** `SignInIdentity.person`: nobody else ever opens this database. */
  person: string
  /** Since when the data of before is set aside. */
  since: string
  isAsideErased?: boolean
}

export type AccountMarker = {
  /** The one that the pages show. */
  account: KeptAccount | null
  /** Those of other people, closed until each signs in again. */
  held: KeptAccount[]
  /** Databases to delete: a sleeping tab can hold one open for days. */
  leftovers: string[]
}

export function readAccountMarker(): AccountMarker | null {
  const text = readBrowserText(ACCOUNT_STORAGE_KEY)
  if (!text) return null
  try {
    const { account, held, leftovers } = JSON.parse(
      text,
    ) as Partial<AccountMarker>
    return {
      account: account?.database ? account : null,
      held: Array.isArray(held) ? held : [],
      leftovers: Array.isArray(leftovers) ? leftovers : [],
    }
  } catch {
    return null
  }
}

/** Throws when the browser cannot save it. */
export function updateAccountMarker(
  change: (marker: AccountMarker) => Partial<AccountMarker>,
) {
  const before = readAccountMarker() ?? {
    account: null,
    held: [],
    leftovers: [],
  }
  const marker = { ...before, ...change(before) }
  if (marker.account || marker.held.length + marker.leftovers.length > 0)
    window.localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(marker))
  else removeBrowserText(ACCOUNT_STORAGE_KEY)
}

/** The database that a page of this browser shows, null without an account. */
export const readAccountDatabase = () =>
  readAccountMarker()?.account?.database ?? null
