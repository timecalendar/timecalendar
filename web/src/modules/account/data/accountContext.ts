import type {
  DeleteAccountAnswer,
  JoinResult,
} from "@timecalendar/client-core/sync"
import { createContext, useContext, useSyncExternalStore } from "react"
import type { Account } from "./accountSource"

/** What is said once something is over. */
export type Ending =
  | { kind: "joined"; result: JoinResult }
  | { kind: "deleted"; apple: DeleteAccountAnswer["apple"] | null }

export type AccountSheetState = {
  isOpen: boolean
  ending: Ending | null
  /** The account has left: a page says so, and nothing else is shown. */
  isGone: boolean
  open: () => void
  close: () => void
  end: (ending: Ending) => void
}

export type AccountContextValue = {
  account: Account
  /** The code of the screens, loaded only when there is an account to show. */
  screens: typeof import("../screens")
  sheet: AccountSheetState
}

export const AccountContext = createContext<AccountContextValue | null>(null)

/**
 * For the few places of the calendar that mention the account: its components,
 * or null when it is not offered.
 */
export const useAccountScreens = () =>
  useContext(AccountContext)?.screens ?? null

/** Inside the screens of the account: its state and its actions. */
export function useAccount() {
  const value = useContext(AccountContext)
  if (!value) throw new Error("There is no account here.")
  const { client, session } = value.account
  const state = useSyncExternalStore(client.subscribe, client.getState)
  return { state, client, session, sheet: value.sheet }
}
