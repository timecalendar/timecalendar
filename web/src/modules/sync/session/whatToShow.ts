import type { KeptAccount } from "../../calendar/store/givenToAccount"

// The one rule about what a page shows: the account kept in this browser, and
// who is signed in on our server.

/** Who is signed in, as far as this page knows. */
export type Session =
  /** Just back from the sign-in page: our server did not answer yet. */
  | { status: "returning" }
  /** Our server cannot be asked, for example offline. */
  | { status: "unknown" }
  | { status: "none" }
  | {
      status: "signedIn"
      /** `SignInIdentity.person`. */
      person: string
      /** The box "stay signed in": without it nothing is kept here. */
      keep: boolean
    }

export type Kept = Pick<KeptAccount, "person"> & {
  /** Whether the student answered what to do with the calendar of before. */
  isJoined: boolean
}

export type Shown =
  | "loading"
  /** What this browser holds without an account. */
  | "local"
  /** The account kept here. */
  | "kept"
  /** The account of the person signed in, which this browser does not keep. */
  | "new"
  /** Whether to remove the account kept here, which is of somebody else. */
  | "question"

/**
 * An account that was never joined leaves without a question when the page shows
 * "local" or "new": what this browser held before it is still there.
 */
export function whatToShow(kept: Kept | null, session: Session): Shown {
  switch (session.status) {
    case "returning":
      return "loading"
    case "unknown":
      return kept ? "kept" : "local"
    case "none":
      return kept?.isJoined ? "kept" : "local"
    case "signedIn":
      if (!kept) return "new"
      if (kept.person === session.person) return "kept"
      return kept.isJoined ? "question" : "new"
  }
}
