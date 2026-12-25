import { sha256Hex } from "../../classes/sha256"
import type { Instant } from "./kinds"

// The other routes of an account, and the errors of all of them.

/** The status of each code. The device reads the code only. */
export const ERROR_STATUS = {
  INVALID_REQUEST: 400,
  UNAUTHENTICATED: 401,
  /**
   * No account for this person, or the account named exists nowhere: a restore
   * erased it.
   */
  ACCOUNT_NOT_STARTED: 404,
  /** The account or the person named exists and is not the one of the token. */
  OTHER_ACCOUNT: 409,
  /** Deletion: Apple confirmed for somebody else. */
  OTHER_PERSON: 409,
  ACCOUNT_DELETED: 410,
  TOO_LARGE: 413,
  UPDATE_REQUIRED: 426,
  /** With the header `Retry-After`. */
  TOO_MANY_REQUESTS: 429,
  SYNC_PAUSED: 503,
  NEW_ACCOUNTS_PAUSED: 503,
  /** The route has no code yet. */
  NOT_OFFERED: 503,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

/** An error of ours. Anything else, or a code we do not know, is "try later". */
export type ErrorAnswer = {
  readonly statusCode: number
  readonly code: ErrorCode
  /** For the logs, never for the student. */
  readonly message: string
}

/** `GET /v1/client-configuration`, for the platform named in the header. */
export type ClientConfiguration = {
  readonly sync: {
    readonly enabled: boolean
    /** The lowest version of the phone app allowed, null for no limit. */
    readonly minimumVersion: string | null
  }
  readonly signIn: {
    readonly offered: boolean
    /** The first version that may offer it. */
    readonly minimumVersion: string | null
  }
  readonly newAccounts: { readonly enabled: boolean }
  /** The line "Répéter" of the form of a personal event. Synced or not. */
  readonly repeat: {
    readonly offered: boolean
    /** The first version of the phone app that may offer it. */
    readonly minimumVersion: string | null
  }
}

export type Account = { readonly id: string; readonly createdAt: Instant }

/**
 * `GET /v1/account`, and `POST /v1/account`, which answers `open`. The first also
 * answers during a pause and for a blocked account: deleting needs this id.
 */
export type AccountAnswer = {
  /** `getPerson` of the token. */
  readonly person: string
} & (
  | { readonly status: "none"; readonly account: null }
  | { readonly status: "open"; readonly account: Account }
  | { readonly status: "closed"; readonly account: null }
)

/**
 * `POST /v1/account`. The person of the sheet the student confirmed. Another one
 * is `OTHER_ACCOUNT`, before anything is read or created.
 */
export type StartAccountRequest = { readonly person: string }

/** `POST /v1/account/calendar-matches`. Stores nothing. */
export type CalendarMatchesRequest = {
  readonly account: string
  readonly tokens: readonly string[]
}

/** The calendar of this token is already in the account, as `subscription`. */
export type CalendarMatch = {
  readonly token: string
  readonly subscription: string
}

export type CalendarMatchesAnswer = {
  readonly matches: readonly CalendarMatch[]
}

/** `POST /v1/account/sign-out-others`. */
export type SignOutOthersRequest = { readonly account: string }
export type SignOutOthersAnswer = { readonly currentSessionKept: true }

/** `DELETE /v1/account`. */
export type DeleteAccountRequest = {
  readonly account: string
  /** The access token of the second sign-in with Apple, null without it. */
  readonly appleConfirmation: string | null
}

/** Unless `withdrawn`, a student who used Apple reads Apple's manual steps. */
export type DeleteAccountAnswer = {
  readonly apple: "withdrawn" | "failed" | "skipped"
}

/** `GET /v1/closed-accounts/{id}`. Also false for an id that never existed. */
export type ClosedAccountAnswer = { readonly closed: boolean }

/**
 * Who signed in, without saying who: made from the `iss` and `sub` of the token.
 * `person` is never logged. A phone does not keep it after joining. A browser
 * that keeps an account keeps it beside that account and in the readable cookie,
 * to recognise the student who returns (D08).
 */
export const getPerson = (issuer: string, subject: string): string =>
  sha256Hex(`${issuer}\n${subject}`).slice(0, 32)

/** What a student reads to support: "0D52-1F3A", the start of the account id. */
export function getSupportCode(accountId: string): string {
  const digits = accountId.replaceAll("-", "").slice(0, 8).toUpperCase()
  return `${digits.slice(0, 4)}-${digits.slice(4)}`
}
