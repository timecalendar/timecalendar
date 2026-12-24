import type { SignedInState, SyncState } from "@timecalendar/client-core/sync"

/** Signed in, or the session ended by itself: the data is the account's. */
export const isSignedIn = (state: SyncState): state is SignedInState =>
  "waiting" in state
