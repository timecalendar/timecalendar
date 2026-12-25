import { type ReactNode, useMemo, useReducer } from "react"
import type { JoinResult } from "@timecalendar/client-core/sync"
import { AccountSheetContext } from "../data/accountContext"

type SheetState = {
  isOpen: boolean
  joined: JoinResult | null
  isRead: boolean
}
type SheetAction = "open" | "close" | JoinResult

// The end of joining stays while the sheet closes, and leaves at the next
// opening. When it comes while the sheet is closed, it waits for it.
const changeSheet = (state: SheetState, action: SheetAction): SheetState => {
  if (action === "open")
    return state.isRead
      ? { isOpen: true, joined: null, isRead: false }
      : { ...state, isOpen: true }
  if (action === "close") return { ...state, isOpen: false, isRead: true }
  return { ...state, joined: action, isRead: false }
}

export type AccountVisitProps = {
  /** Null while no account is offered. */
  sheet: ReactNode
  children: ReactNode
}

/** The calendar and the sheet of the account, for one person. */
export function AccountVisit({ sheet, children }: AccountVisitProps) {
  const [{ isOpen, joined }, change] = useReducer(changeSheet, {
    isOpen: false,
    joined: null,
    isRead: false,
  })
  const value = useMemo(
    () => ({
      isOpen,
      joined,
      open: () => change("open"),
      close: () => change("close"),
      endJoining: change,
    }),
    [isOpen, joined],
  )
  return (
    <AccountSheetContext value={value}>
      {children}
      {sheet}
    </AccountSheetContext>
  )
}
