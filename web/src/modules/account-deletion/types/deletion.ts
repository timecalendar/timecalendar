import type { DeleteAccountAnswer } from "@timecalendar/client-core/sync"

/** What this page knows of the account of the student who signed in. */
export type DeletableAccount =
  | { status: "open"; id: string }
  | {
      status:
        /** This sign-in never started an account. */
        | "none"
        | "closed"
        /** Our API has no code for accounts yet. */
        | "notOffered"
        | "unreadable"
    }

export type DeletionState =
  /** An environment without the settings of a sign-in. */
  | { status: "notOffered" }
  | { status: "unavailable" }
  | { status: "signedOut" }
  | {
      status: "signedIn"
      person: string
      /** Only for the student to read. `null` when the token holds none. */
      address: string | null
      /** Tells this session from another one, and opens none. */
      session: string
      account: DeletableAccount
      /** The second sign-in, with Apple, is done and still valid. */
      isAppleConfirmed: boolean
    }

export type DeletionResult =
  | { status: "deleted"; apple: DeleteAccountAnswer["apple"] }
  | {
      status:
        /** The account still exists. */
        | "failed"
        /** The answer was lost, and the account could not be read again. */
        | "unknown"
        | "notOffered"
        /** Apple confirmed for somebody else. */
        | "otherPerson"
        /** The session is over, or is somebody else's: read the state again. */
        | "changed"
        /** There is no account to delete. */
        | "none"
    }

export type SignOutResult = "signedOut" | "changed" | "unavailable"
