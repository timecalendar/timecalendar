import type { JoinResult } from "@timecalendar/client-core/sync"
import { createContext, useContext, useSyncExternalStore } from "react"
import type { Account, Arrival } from "./accountSource"

/** The one sheet of the account. */
export type AccountSheetState = {
  isOpen: boolean
  /** What joining gave, until the student has read it. */
  joined: JoinResult | null
  open: () => void
  close: () => void
  endJoining: (result: JoinResult) => void
}

/** The server deleted the account. The data of this browser goes next. */
export type Deletion = {
  /** For who used Apple: whether it was removed there too. */
  apple: "withdrawn" | "byHand" | null
  removal: "running" | "failed" | "done"
}

/** The page after a deletion, and its buttons. */
export type DeletionState = {
  deletion: Deletion | null
  begin: (apple: Deletion["apple"]) => Promise<void>
  retry: () => Promise<void>
  close: () => Promise<void>
}

export type AccountContextValue = {
  account: Account
  /** The code of the screens, loaded only when there is an account to show. */
  screens: typeof import("../screens")
  /** Why the page was opened. Only for the person who opened it. */
  arrival: Arrival | null
  deleting: DeletionState
  /**
   * Whether this page still has the session of `account`. Ask after each wait,
   * before anything that is not for the storage of `account` alone.
   */
  isCurrent: () => boolean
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
  const { arrival, deleting, isCurrent } = value
  return { state, client, session, arrival, deleting, isCurrent }
}

export function useAccountSheet() {
  const sheet = useContext(AccountSheetContext)
  if (!sheet) throw new Error("The account has left this page.")
  return sheet
}
