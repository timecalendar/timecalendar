import type { SignInIdentity, SyncClient } from "@timecalendar/client-core/sync"
import { createStandInClient } from "@timecalendar/client-core/sync/testing"
import { createContext, useContext, useSyncExternalStore } from "react"

/** Each result except the first two has its sentence in screens.md. */
export type SignInResult =
  | "signedIn"
  /** The student closed the sign-in page. */
  | "closed"
  | "offline"
  | "wrongClock"
  | "unavailable"
  | "failed"

/** Filled by T25: who is signed in, and the way to sign in. */
export type AccountSession = {
  /** Goes whole to `client.beginJoin`: `person` and the address are read together. */
  readonly identity: SignInIdentity | null
  readonly signIn: (method: SignInIdentity["method"]) => Promise<SignInResult>
}

type Account = AccountSession & { readonly client: SyncClient }

// Signed out, sends nothing and stores nothing. So `useAccount` works on every
// screen before T25 gives the session and T55 the client.
const NOT_CONNECTED: Account = {
  client: createStandInClient(),
  identity: null,
  signIn: () => Promise.resolve("unavailable"),
}

const AccountContext = createContext<Account>(NOT_CONNECTED)

/** Gives the account to the screens. A test or a story gives a stand-in client. */
export const AccountProvider = AccountContext.Provider

/** All that a screen needs: the state, who is signed in, and the actions. */
export function useAccount() {
  const { client, identity, signIn } = useContext(AccountContext)
  const state = useSyncExternalStore(
    client.subscribe,
    client.getState,
    client.getState,
  )
  return { state, identity, signIn, client }
}
