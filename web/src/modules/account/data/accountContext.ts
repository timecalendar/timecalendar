import type { JoinResult } from "@timecalendar/client-core/sync"
import { createContext, useContext, useSyncExternalStore } from "react"
import type { Account } from "./accountSource"

/** The one sheet of the account. */
export type AccountSheetState = {
  isOpen: boolean
  /** What joining gave, until the student has read it. */
  joined: JoinResult | null
  open: () => void
  close: () => void
  endJoining: (result: JoinResult) => void
}

/** The server deleted the account, from this page. `left` says what follows. */
export type Deletion = {
  /** For who used Apple: whether it was removed there too. */
  apple: "withdrawn" | "byHand" | null
}

export type DeletionState = {
  deletion: Deletion | null
  begin: (apple: Deletion["apple"]) => Promise<void>
}

export type AccountContextValue = {
  account: Account
  /** The code of the screens, loaded only when there is an account to show. */
  screens: typeof import("../screens")
  deleting: DeletionState
}

export const AccountContext = createContext<AccountContextValue | null>(null)
export const AccountSheetContext = createContext<AccountSheetState | null>(null)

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
  return { state, client, session, deleting: value.deleting }
}

export function useAccountSheet() {
  const sheet = useContext(AccountSheetContext)
  if (!sheet) throw new Error("The account has left this page.")
  return sheet
}
