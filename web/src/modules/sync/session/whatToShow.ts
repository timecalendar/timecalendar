import type { KeptAccount } from "../../calendar/store/givenToAccount"

export type Kept = Pick<KeptAccount, "person"> & {
  /** Whether the student answered what to do with the calendar of before. */
  isJoined: boolean
}

export type Shown =
  /** What this browser holds without an account. */
  | "local"
  /** The account kept here. */
  | "kept"
  /** The account of the person signed in, which this browser does not keep. */
  | "new"
  /** Whether to remove the account kept here, which is of somebody else. */
  | "question"

/**
 * The one rule about what a page shows, from the account kept in this browser
 * and the person signed in to it. An account that was never joined leaves without
 * a question: what this browser held before it is still there.
 */
export function whatToShow(kept: Kept | null, person: string | null): Shown {
  if (kept && kept.person === person) return "kept"
  if (kept?.isJoined) return person ? "question" : "kept"
  return person ? "new" : "local"
}
