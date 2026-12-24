import type { SyncState } from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  type StandInScene,
} from "@timecalendar/client-core/sync/testing"
import type { LeftBecause } from "@/modules/sync/session/accountSession"
import { isSignedIn } from "../business/accountState"
import type { Account, AccountSession } from "../data/accountSource"

export type FakeAccount = Account & {
  readonly client: ReturnType<typeof createStandInClient>
}

/** Empties the page when the account leaves it, from here or from another tab. */
function followAccount(client: FakeAccount["client"]): AccountSession["left"] {
  const next = (state: SyncState, before?: SyncState): LeftBecause | null => {
    if (state.status === "otherAccount") return "otherAccount"
    if (isSignedIn(state)) return null
    return before && isSignedIn(before) ? "signedOut" : because
  }
  let because: LeftBecause | null = null
  let before: SyncState | undefined
  const listeners = new Set<() => void>()
  const change = (now: LeftBecause | null) => {
    because = now
    for (const listener of listeners) listener()
  }
  const follow = () => {
    const state = client.getState()
    change(next(state, before))
    before = state
  }
  follow()
  client.subscribe(follow)
  return {
    get: () => because,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close: () => {
      change(null)
      return Promise.resolve()
    },
  }
}

/** An account that sends nothing, for the stories and the tests only. */
export const makeAccount = (
  scene: Partial<StandInScene> = {},
  session: Partial<AccountSession> = {},
): FakeAccount => {
  const client = createStandInClient(scene)
  return {
    client,
    // What the session of a student who used Google answers.
    session: {
      identity: IDENTITIES.google,
      arrival: null,
      left: followAccount(client),
      signInHref: (method, stay) => `#${method}-${stay ? "stay" : "leave"}`,
      appleHref: "#confirm-with-apple",
      end: () => Promise.resolve(),
      signOutOthers: () => Promise.resolve(),
      deleteAccount: () => Promise.resolve({ apple: "skipped" }),
      ...session,
    },
  }
}
