import type { SignedInState, SyncState } from "@timecalendar/client-core/sync"

/** Signed in, or the session ended by itself: the data is the account's. */
export const isSignedIn = (state: SyncState): state is SignedInState =>
  "waiting" in state

/** Nothing that is shown stays here once the page is closed. */
export const keepsNothing = (state: SyncState) =>
  "keeps" in state && state.keeps !== "device"

/** Items of this browser that are not in the account, refused ones included. */
export const hasUnsent = (state: SyncState) =>
  isSignedIn(state) && state.waiting + state.refused > 0

/** Leaving or reloading the page now would lose edits for good. */
export const wouldLoseEdits = (state: SyncState) =>
  keepsNothing(state) && hasUnsent(state)

/** Sync waits for the student, who must do something. */
export const isStopped = (state: SyncState) =>
  state.status === "sessionEnded" ||
  state.status === "updateRequired" ||
  state.status === "notStarted"
