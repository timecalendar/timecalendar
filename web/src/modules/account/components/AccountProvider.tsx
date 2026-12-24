import {
  type ReactNode,
  useMemo,
  useReducer,
  useSyncExternalStore,
} from "react"
import {
  AccountContext,
  type AccountContextValue,
  type Ending,
} from "../data/accountContext"

export type OpenedAccount = Pick<AccountContextValue, "account" | "screens">

type SheetState = { isOpen: boolean; ending: Ending | null; isRead: boolean }
type SheetAction = "open" | "close" | Ending

// The end of joining stays while the sheet closes, and leaves at the next
// opening. When it comes while the sheet is closed, it waits for it. A deletion
// has a page of its own, closed at once.
const changeSheet = (state: SheetState, action: SheetAction): SheetState => {
  if (action === "open")
    return state.isRead
      ? { isOpen: true, ending: null, isRead: false }
      : { ...state, isOpen: true }
  if (action === "close")
    return {
      isOpen: false,
      ending: state.ending?.kind === "deleted" ? null : state.ending,
      isRead: true,
    }
  return { ...state, ending: action, isRead: false }
}

export type AccountProviderProps = {
  /** Null shows nothing of the account anywhere. */
  opened: OpenedAccount | null
  children: ReactNode
}

const nothingToFollow = () => () => undefined

/**
 * Gives the account to the calendar, and holds its sheet. Once the account has
 * left, a page replaces the calendar, so that nothing of it stays behind.
 */
export function AccountProvider({ opened, children }: AccountProviderProps) {
  const [{ isOpen, ending }, change] = useReducer(changeSheet, {
    isOpen: false,
    ending: null,
    isRead: false,
  })
  const left = opened?.account.session.left
  const because = useSyncExternalStore(
    left?.subscribe ?? nothingToFollow,
    () => left?.get() ?? null,
  )
  const isGone = because !== null || ending?.kind === "deleted"
  const value = useMemo(
    () =>
      opened && {
        ...opened,
        sheet: {
          isOpen,
          ending,
          isGone,
          open: () => change("open"),
          close: () => change("close"),
          end: change,
        },
      },
    [opened, isOpen, ending, isGone],
  )
  return (
    <AccountContext value={value}>
      {opened && isGone ? <opened.screens.AccountGone /> : children}
      {opened && <opened.screens.AccountSheet />}
    </AccountContext>
  )
}
