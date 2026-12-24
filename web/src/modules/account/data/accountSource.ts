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

/** What the session of the website gives, next to the client of the sync. */
export type AccountSession = {
  /**
   * Who is signed in. Also known once a session has ended, to sign in again, and
   * while `left` says that the page is empty.
   */
  readonly identity: SignInIdentity | null
  readonly arrival: Arrival | null
  /**
   * Why this page is empty, from `useAccountSession`: signed out, here or in
   * another tab, or somebody else signed in. A page then takes the place of the
   * calendar. `close` comes when the student has read it: the calendar shows
   * what this browser has without the account.
   */
  readonly left: {
    readonly get: () => LeftBecause | null
    readonly subscribe: (listener: () => void) => () => void
    readonly close: () => Promise<void>
  }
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
