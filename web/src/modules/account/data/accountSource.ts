import type {
  DeleteAccountAnswer,
  SignInIdentity,
  SyncClient,
} from "@timecalendar/client-core/sync"
import type { LeftBecause } from "@/modules/sync/session/accountSession"

export type SignInMethod = SignInIdentity["method"]

/** Why this page was just opened, when it is about the account. */
export type Arrival =
  /** Back from the sign-in page: the data of this browser joins the account. */
  | "signedIn"
  | "signInFailed"
  | "signInUnavailable"
  /** Back from Apple, before a deletion: the student confirms it once more. */
  | "appleConfirmed"

/** Something that changes: the same value until it tells its listeners. */
export type Live<T> = {
  readonly get: () => T
  readonly subscribe: (listener: () => void) => () => void
}

/** Why this page is empty. `lost` counts the edits that only this tab had. */
export type Left =
  | {
      readonly because: Extract<LeftBecause, "signedOut">
      readonly lost: number
      /** False while some data may still be in this browser. */
      readonly isCleaned: boolean
    }
  | {
      readonly because: Extract<LeftBecause, "otherAccount">
      readonly lost: number
    }

export type KeptAccountAnswer =
  /** The question is over: the session takes it away. */
  | { readonly status: "done" }
  /** Nothing changed. */
  | { readonly status: "failed" }
  /** Nothing was removed: the number is not the confirmed one any more. */
  | { readonly status: "ask"; readonly unsent: number | null }
  /** The removal stopped halfway. The same button goes on with it. */
  | { readonly status: "notCleaned" }

/** This browser keeps the data of somebody else than the person signed in. */
export type KeptAccountQuestion = {
  /** Who has just signed in. Nothing here says whose data is kept. */
  readonly identity: SignInIdentity
  /** The edits that are not in the other account, null when not known. */
  readonly unsent: number | null
  /** Ends the new session. */
  readonly onCancel: () => Promise<KeptAccountAnswer>
  /** Removes the data. `confirmed` is the number that the student has read. */
  readonly onRemove: (confirmed: number | null) => Promise<KeptAccountAnswer>
}

/** What the session of the website gives, next to the client of the sync. */
export type AccountSession = {
  /**
   * Of the session that this account belongs to, null when nobody is signed in.
   * It is the same after the same student signs in again, and in no other case.
   * Another id comes with another `Account`: whatever was started for this one
   * then does nothing more.
   */
  readonly id: string | null
  /**
   * Who is signed in. Also known once a session has ended, to sign in again, and
   * while `left` says that the page is empty.
   */
  readonly identity: SignInIdentity | null
  readonly arrival: Arrival | null
  /**
   * Why this page is empty, from `useAccountSession`: signed out, here or in
   * another tab, or somebody else signed in. A page then takes the place of the
   * calendar. `clean` tries again to remove what is still here. `close` comes
   * when the student has read it: the calendar shows what this browser has
   * without the account.
   */
  readonly left: Live<Left | null> & {
    readonly clean: () => Promise<void>
    readonly close: () => Promise<void>
  }
  /**
   * Set while the student must first say what becomes of another account that
   * this browser keeps. Its page takes the place of the calendar.
   */
  readonly question: Live<KeptAccountQuestion | null>
  /** Whether a sign-out empties other tabs, which keep nothing themselves. */
  readonly hasOtherTabs: () => Promise<boolean>
  /**
   * The address of a link: the content policy lets no form lead to another
   * site. `stay` is the box "Stay signed in on this computer".
   */
  readonly signInHref: (method: SignInMethod, stay: boolean) => string
  /** The link that confirms with Apple before a deletion. */
  readonly appleHref: string
  /** Ends the session of this browser, once its data is gone. Never throws. */
  readonly end: () => Promise<void>
  readonly signOutOthers: () => Promise<void>
  readonly deleteAccount: () => Promise<DeleteAccountAnswer>
}

export type Account = {
  readonly client: SyncClient
  readonly session: AccountSession
}

/**
 * The one place that connects the screens to a real account, filled by T57. Until
 * then there is none, so nothing about an account is shown, switch on or not. T57
 * also answers null while the server does not offer to sign in and nobody is
 * signed in. The stand-in client of the stories and tests never comes here.
 */
export const openAccount = (): Promise<Account | null> => Promise.resolve(null)
