import type { Contents, FieldDifference, JoiningSheet } from "./comparison"
import type { Instant } from "./kinds"
import type { Refusal, SyncAnswer, SyncRequest } from "./messages"
import type {
  AccountAnswer,
  CalendarMatchesAnswer,
  CalendarMatchesRequest,
  ErrorCode,
  StartAccountRequest,
} from "./routes"
import type {
  NotInAccount,
  OfferedText,
  RecordRef,
  SetAside,
  Snapshot,
  SyncMemory,
  SyncStorage,
} from "./storage"

// What the engine asks of the network and of the platform, and what it offers to
// the apps. Filled by T19.

export type NetworkAnswer<T> =
  | { readonly status: "ok"; readonly answer: T }
  | {
      readonly status: "error"
      readonly code: ErrorCode
      /** The header `Retry-After`, in seconds. */
      readonly retryAfter: number | null
    }
  /**
   * No network (`isOffline`), a server that is down, an answer that is not ours
   * or a code we do not know: try later.
   */
  | { readonly status: "none"; readonly isOffline: boolean }

/**
 * Each app's calls, through the generated client. It adds the session and the
 * version header, and refreshes the token once after a 401. It never throws.
 */
export type SyncNetwork = {
  sync: (request: SyncRequest) => Promise<NetworkAnswer<SyncAnswer>>
  /** `GET /v1/account`. */
  readAccount: () => Promise<NetworkAnswer<AccountAnswer>>
  /** `POST /v1/account`, only when the student confirms. */
  startAccount: (
    request: StartAccountRequest,
  ) => Promise<NetworkAnswer<AccountAnswer>>
  matchCalendars: (
    request: CalendarMatchesRequest,
  ) => Promise<NetworkAnswer<CalendarMatchesAnswer>>
}

export type SyncPlatform = {
  /** The device's clock, in milliseconds since 1970. */
  now: () => number
  /** A random UUID. */
  newId: () => string
  /** From 0 to 1, for the waiting times. */
  random: () => number
}

/** From the session of each app, for the first line of the account screen. */
export type SignInIdentity = {
  /**
   * `getPerson` of this session, read together with the address: the person
   * named on the sheet is the one whose account is joined.
   */
  readonly person: string
  readonly method: "apple" | "google" | "email"
  /** Null when Apple hides it: "Apple (hidden address)". */
  readonly address: string | null
}

export type SyncDetails = {
  /** Items with an edit that waits: "3 changes waiting to be sent". */
  readonly waiting: number
  /** Items the account refused: "1 item is too long to sync". */
  readonly refused: number
  readonly lastSyncAt: Instant | null
  /** Shown with `lastError`, for support. */
  readonly supportCode: string
  readonly lastError: SyncMemory["lastError"]
  /** The storage of this device, for the line of the website's sidebar. */
  readonly keeps: SyncStorage["keeps"]
  /** "Put back the data from before 12 March." */
  readonly setAside: SetAside | null
}

/**
 * One line of the account screen. When several are true, the first one wins, but for a
 * change that only an update of the app can send: it is `waiting` after `itemsRefused`.
 */
export type SignedInState = SyncDetails &
  (
    | { readonly status: "sessionEnded"; readonly since: Instant }
    | { readonly status: "updateRequired"; readonly since: Instant }
    /** The account was erased by a restore: the screen offers to start again. */
    | { readonly status: "notStarted"; readonly since: Instant }
    | { readonly status: "offline" }
    /** Paused by us, or a problem on our side. */
    | { readonly status: "paused" }
    | { readonly status: "waiting" }
    | { readonly status: "itemsRefused" }
    | { readonly status: "upToDate" }
  )

/** Everything a screen can show about the account. */
export type SyncState =
  | {
      readonly status: "signedOut"
      readonly keeps: SyncStorage["keeps"]
      readonly setAside: SetAside | null
    }
  /** The account is read or joined: "Your data is on its way". */
  | { readonly status: "joining"; readonly keeps: SyncStorage["keeps"] }
  | SignedInState
  /** The session belongs to somebody else: a tab empties itself. */
  | { readonly status: "otherAccount" }
  /** Deleted from another device. Said until `closeAccountDeleted`. */
  | {
      readonly status: "accountDeleted"
      readonly isDataKept: boolean
      readonly setAside: SetAside | null
    }

export type SyncStatus = SyncState["status"]

/** What the end of joining shows. */
export type JoinResult = {
  readonly contents: Contents
  readonly differences: readonly FieldDifference[]
}

export type JoinStep =
  /** Nothing has left the device or changed the account. */
  | { readonly step: "ask"; readonly sheet: JoiningSheet }
  | { readonly step: "done"; readonly result: JoinResult }
  /** Try again later, or no room for the copy. Nothing changed. */
  | {
      readonly step: "failed"
      readonly reason:
        | "offline"
        | "unavailable"
        | "newAccountsPaused"
        | "noSpace"
        /**
         * Somebody else signed in meanwhile. Nothing is erased here, and the
         * session is not ended: it is the other person's.
         */
        | "otherAccount"
    }

/**
 * What signing out would lose, and the moment it was read. `count` has the texts
 * of `offered` too: an item in two lists counts once, and an event with its tasks
 * is one item.
 */
export type SignOutList = NotInAccount & {
  /**
   * The texts that `listOffers` gives, closed or not. `remove` and `putBack` end
   * them. `keep` does not: its warning counts `waiting` and `refused` only.
   */
  readonly offered: readonly NamedOffer[]
  readonly revision: Snapshot["revision"]
}

export type SignOutStep =
  /** Something changed since the list was shown. Nothing was erased. */
  | { readonly step: "ask"; readonly list: SignOutList }
  | { readonly step: "done" }

/** An item the account refused, for the list behind [View]. */
export type RefusedItem = RecordRef & {
  readonly name: string
  readonly refused: readonly Refusal[]
}

/** A text to offer back, with the name of its item. */
export type NamedOffer = OfferedText & { readonly name: string }

export type SyncRun = {
  readonly state: SyncState
  /** When the app should call again by itself, null for its usual moments. */
  readonly retryAfterMs: number | null
}

export type SyncClient = {
  /** The same object until something changes. */
  getState: () => SyncState
  /** Calls back after each change of state. Returns how to stop. */
  subscribe: (listener: () => void) => () => void

  /** Reads the storage when the app starts. Sends nothing. */
  start: () => Promise<void>
  /**
   * Sends what waits and reads what is new, page after page, comparing when
   * needed. One run at a time: a call meanwhile gets a run that starts after.
   */
  syncNow: () => Promise<SyncRun>

  /**
   * After every sign-in, and to start again an account that is `notStarted`:
   * reads the account, compares, and asks when needed. An answer about another
   * person than `identity` stops it, also when the account exists. An account
   * just started is downloaded and compared too: it may not be empty.
   */
  beginJoin: (identity: SignInIdentity) => Promise<JoinStep>
  /** The answer to `ask`. `cancel` leaves both sides as they were. */
  answerJoin: (choice: "add" | "doNotAdd") => Promise<JoinStep>
  cancelJoin: () => Promise<void>

  /**
   * Sends what waits, then says what is still not in the account, with the texts
   * thrown away that this device still offers.
   */
  prepareSignOut: () => Promise<SignOutList>
  /**
   * `keep` changes nothing here. `remove` erases all that the storage holds; the
   * app erases the rest. Work started before cannot write after it.
   *
   * `remove` takes the revision of the list that was shown. When it differs from
   * the present one and something is not in the account, the answer is `ask` with
   * the new list. The erase uses the revision just read, and `stale` means start
   * again.
   */
  signOut: (
    ...choice:
      | [choice: "keep"]
      | [choice: "remove", revision: Snapshot["revision"]]
  ) => Promise<SignOutStep>
  /**
   * Puts back the copy set aside. The device then never had an account. It
   * erases the queue and the offers too, so it asks again as `remove` does.
   */
  putBack: (revision: Snapshot["revision"]) => Promise<SignOutStep>

  listRefused: () => Promise<readonly RefusedItem[]>
  /** The oldest first. A line shows those that are not `closed`. */
  listOffers: () => Promise<readonly NamedOffer[]>
  /**
   * Creates the item again, with its tasks, under ids made from the old ones.
   * With `at` null and `seen` 0, it only fills: what another device restored and
   * edited stays.
   */
  restoreOffer: (offer: RecordRef) => Promise<void>
  closeOffer: (offer: RecordRef) => Promise<void>

  /** Told by the session of the app: only `invalid_grant` ends one. */
  sessionEnded: () => Promise<void>
  /** Told by the app: this device deleted it, or it is a closed account. */
  accountDeleted: () => Promise<void>
  closeAccountDeleted: () => Promise<void>
}

export type SyncClientOptions = {
  readonly storage: SyncStorage
  readonly network: SyncNetwork
  readonly platform: SyncPlatform
  /** The address of our server. */
  readonly server: string
  /** A browser removes its copy when the account is deleted. */
  readonly whenDeleted: "keepData" | "removeData"
}

export type CreateSyncClient = (options: SyncClientOptions) => SyncClient
