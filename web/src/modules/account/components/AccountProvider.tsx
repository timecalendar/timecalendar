import { type ReactNode, useMemo, useSyncExternalStore } from "react"
import { PageVisitContext } from "@/lib/pageVisit"
import { useDeletion } from "../business/useDeletion"
import { useVisits } from "../business/useVisits"
import {
  AccountContext,
  type AccountContextValue,
} from "../data/accountContext"
import { AccountVisit } from "./AccountVisit"

export type OpenedAccount = Pick<AccountContextValue, "account" | "screens">

export type AccountProviderProps = {
  /** Null shows nothing of the account anywhere. */
  opened: OpenedAccount | null
  children: ReactNode
}

const nothingToFollow = () => () => undefined

/**
 * Gives the account to the calendar. Once it has left, a page replaces the
 * calendar. Every person starts with new screens, so that nothing of the one
 * before stays behind: no dialog, no menu, no text being typed.
 */
export function AccountProvider({ opened, children }: AccountProviderProps) {
  const account = opened?.account ?? null
  const { visit, endVisit } = useVisits(account)
  const deleting = useDeletion(account, visit, endVisit)
  const left = account?.session.left
  const because = useSyncExternalStore(
    left?.subscribe ?? nothingToFollow,
    () => left?.get() ?? null,
  )
  const isGone = because !== null || deleting.deletion !== null
  const arrival = visit.number === 0 ? (account?.session.arrival ?? null) : null
  const value = useMemo(
    () => opened && { ...opened, arrival, deleting },
    [opened, arrival, deleting],
  )
  return (
    <PageVisitContext value={visit}>
      <AccountContext value={value}>
        {opened && isGone ? (
          <opened.screens.AccountGone />
        ) : (
          <AccountVisit
            key={visit.number}
            sheet={opened && <opened.screens.AccountSheet />}
          >
            {children}
          </AccountVisit>
        )}
      </AccountContext>
    </PageVisitContext>
  )
}
