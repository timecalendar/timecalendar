import type { SyncState } from "@timecalendar/client-core/sync"
import { createStandInClient } from "@timecalendar/client-core/sync/testing"

import type { SessionState } from "./session"

// Until T55 gives the real sync client. Nothing leaves the phone and nothing comes, so
// a phone that is signed in says that the sync is paused.

const DETAILS = {
  waiting: 0,
  refused: 0,
  lastSyncAt: null,
  supportCode: "0000-0000",
  lastError: null,
  keeps: "device",
  setAside: null,
} as const

const SHOWN = {
  signedOut: () => ({ status: "signedOut", keeps: "device", setAside: null }),
  signedIn: () => ({ ...DETAILS, status: "paused" }),
  ended: () => ({
    ...DETAILS,
    status: "sessionEnded",
    since: new Date().toISOString(),
  }),
} satisfies Record<SessionState["status"], () => SyncState>

export function createStandInAccount(getSession: () => SessionState) {
  const client = createStandInClient()
  /** Follows the session, as the real client does by itself. */
  const follow = () => {
    const { status } = getSession()
    // "This account was deleted" stays until the student closes it.
    const isDeleted = client.getState().status === "accountDeleted"
    if (isDeleted && status === "signedOut") return
    client.show({ state: SHOWN[status]() })
  }
  // A cancelled joining leaves the phone as the session says, not always signed out.
  const cancelJoin = () => Promise.resolve(follow())
  return { client: { ...client, cancelJoin }, follow }
}
