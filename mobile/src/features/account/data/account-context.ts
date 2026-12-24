import type { SignInIdentity, SyncClient } from "@timecalendar/client-core/sync"
import { createStandInClient } from "@timecalendar/client-core/sync/testing"
import { createContext, useContext, useSyncExternalStore } from "react"

import type { SignInResult, SignInStatus } from "./session"

/** Who is signed in, and the way to sign in. */
export type AccountSession = {
  /** Goes whole to `client.beginJoin`: `person` and the address are read together. */
  readonly identity: SignInIdentity | null
  /** After "signedIn", the question of joining opens by itself. */
  readonly signIn: (method: SignInIdentity["method"]) => Promise<SignInResult>
  /** The sign-in under way or the last one, also after the app was killed meanwhile. */
  readonly signInStatus?: SignInStatus
  readonly clearSignInResult?: () => void
}

type Account = AccountSession & { readonly client: SyncClient }

const IDLE: SignInStatus = { method: null, result: null }
const doNothing = () => undefined

// Signed out, sends nothing and stores nothing. So `useAccount` works on every
// screen, also in a test that gives no account.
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
  const {
    client,
    identity,
    signIn,
    signInStatus = IDLE,
    clearSignInResult = doNothing,
  } = useContext(AccountContext)
  const state = useSyncExternalStore(
    client.subscribe,
    client.getState,
    client.getState,
  )
  return { state, identity, signIn, signInStatus, clearSignInResult, client }
}
