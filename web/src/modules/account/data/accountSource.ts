import type {
  DeleteAccountAnswer,
  JoinStep,
  SignInIdentity,
  SyncClient,
} from "@timecalendar/client-core/sync"
import { isAccountOffered } from "@/lib/env"
import {
  hasAccountSignal,
  readSignedIn,
} from "@/modules/sync/session/accountMarker"
import type {
  KeptAccountQuestion as KeptAccount,
  Left,
  OpenAccount,
} from "@/modules/sync/session/accountSession"
import { hasLocks } from "@/modules/sync/session/withLock"

export type SignInMethod = SignInIdentity["method"]

/** Why this page was just opened, when it is about the account. */
export type Arrival =
  /** Back from the sign-in page: the data of this browser joins the account. */
  | "signedIn"
  /** Signed in and not joined yet: this page was loaded again. */
  | "back"
  | "signInFailed"
  | "signInUnavailable"
  /** Back from Apple, before a deletion: the student confirms it once more. */
  | "appleConfirmed"
  | "appleFailed"
  /** Apple answered for somebody else than the student. */
  | "appleOther"
  /** From a page without the calendar: the student wants to sign out. */
  | "signOut"
  /** Signed out to use another sign-in: the student chooses which. */
  | "choose"

/** Something that changes: the same value until it tells its listeners. */
export type Live<T> = {
  readonly get: () => T
  readonly subscribe: (listener: () => void) => () => void
}

/** The question of the session, with who has just signed in. */
export type KeptAccountQuestion = KeptAccount & {
  /** Null when our server could not say. */
  readonly identity: SignInIdentity | null
}

/**
 * What the session of the website gives, next to the client of the sync. A page
 * has one account, or none, in its whole life.
 */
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
   * calendar, until it is loaded again. `clean` tries again to remove what is
   * still here (`cleanLeft`).
   */
  readonly left: Live<Left | null> & { readonly clean: () => Promise<void> }
  /**
   * Set while the student must first say what becomes of another account that
   * this browser keeps. Its page takes the place of the calendar.
   */
  readonly question: Live<KeptAccountQuestion | null>
  /** What a sign-out loses next to what the client knows of. */
  readonly readRest: OpenAccount["readRest"]
  readonly endRest: OpenAccount["endRest"]
  /**
   * The address of a link: the content policy lets no form lead to another
   * site. `stay` is the box "Stay signed in on this computer".
   */
  readonly signInHref: (method: SignInMethod, stay: boolean) => string
  /**
   * For the student whose account this browser keeps, who ticked the box once.
   * Somebody else who uses this link gets a short session: nothing is saved.
   */
  readonly signInAgainHref: (method: SignInMethod) => string
  /** The link that confirms with Apple before a deletion. */
  readonly appleHref: string
  /** This page without an account, open on the ways to sign in. */
  readonly choiceHref: string
  /** Joins the data of this page to the account of who is signed in. */
  readonly join: () => Promise<JoinStep>
  /** The last write that failed did because this browser has no room left. */
  readonly isFull: () => boolean
  /** Signs this browser out (`leave`), once the client let go of its data. */
  readonly end: (how?: { isDeleted: boolean }) => Promise<void>
  readonly signOutOthers: () => Promise<void>
  /** Rejects when nobody knows whether the account is deleted. */
  readonly deleteAccount: () => Promise<DeleteAccountAnswer | "notDeleted">
}

export type Account = {
  readonly client: SyncClient
  readonly session: AccountSession
}

const isKnown = () => hasAccountSignal() || readSignedIn() !== null

async function open(): Promise<Account | null> {
  const known = isKnown()
  if (!hasLocks() || !(isAccountOffered() || known)) return null
  const offerModule = import("./accountOffer")
  // Start loading the connection chunk in parallel when this browser already
  // has a kept account or sign-in cookie, avoiding a serial chunk waterfall.
  const connectionModule = known ? import("./accountConnection") : null
  connectionModule?.catch(() => undefined)
  const { readOffer } = await offerModule
  const offer = readOffer()
  // The engine is only downloaded for who can use it.
  if (!known && !isKnown() && !(await offer)?.isOffered) return null
  const { connectAccount } = await (connectionModule ??
    import("./accountConnection"))
  return connectAccount(offer)
}

let opening: Promise<Account | null> | null = null
let isOpened = false

/**
 * The one place that connects the screens to a real account. Null when nobody is
 * signed in and our server does not offer it, or when the switch is off and this
 * browser keeps no account: nothing about an account is then shown or asked.
 */
export async function openAccount(): Promise<Account | null> {
  // The calendar comes back on the same page: it has arrived already.
  const isAgain = isOpened
  opening ??= open()
  try {
    const account = await opening
    isOpened = true
    if (account && isAgain) {
      const session = Object.create(account.session, {
        arrival: { value: null },
      }) as AccountSession
      return { ...account, session }
    }
    // It can be offered later, and the student can go to another page meanwhile.
    if (!account) opening = null
    return account
  } catch (error) {
    opening = null
    throw error
  }
}
