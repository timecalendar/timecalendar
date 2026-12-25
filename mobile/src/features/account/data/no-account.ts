import type { SyncClient, SyncState } from "@timecalendar/client-core/sync"

const STATE: SyncState = {
  status: "signedOut",
  keeps: "nothing",
  setAside: null,
}

const refuse = () => Promise.reject(new Error("No account is connected"))
const nothing = () => Promise.resolve([])

/**
 * A screen outside `AccountConnection`: signed out, with nothing to list. No button
 * reaches the rest there, and it does nothing in silence.
 */
export const NO_ACCOUNT: SyncClient = {
  getState: () => STATE,
  subscribe: () => () => undefined,
  start: refuse,
  syncNow: refuse,
  beginJoin: refuse,
  answerJoin: refuse,
  cancelJoin: refuse,
  prepareSignOut: refuse,
  signOut: refuse,
  putBack: refuse,
  listRefused: nothing,
  listOffers: nothing,
  restoreOffer: refuse,
  closeOffer: refuse,
  sessionEnded: refuse,
  accountDeleted: refuse,
  closeAccountDeleted: refuse,
}
