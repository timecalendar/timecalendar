import { type ReactNode, useMemo, useSyncExternalStore } from "react"
import { PageVisitContext } from "@/lib/pageVisit"
import { useDeletion } from "../business/useDeletion"
import { useVisits } from "../business/useVisits"
import {
  AccountContext,
  type AccountContextValue,
} from "../data/accountContext"
import type { Live } from "../data/accountSource"
import { AccountVisit } from "./AccountVisit"

export type OpenedAccount = Pick<AccountContextValue, "account" | "screens">

export type AccountProviderProps = {
  /** Null shows nothing of the account anywhere. */
  opened: OpenedAccount | null
  children: ReactNode
}

const nothing: Live<null> = {
  get: () => null,
  subscribe: () => () => undefined,
}
const useLive = <T,>({ get, subscribe }: Live<T | null>) =>
  useSyncExternalStore<T | null>(subscribe, get, () => null)

/**
 * Gives the account to the calendar. Once it has left, or while a question comes
 * first, a page replaces the calendar. Every session starts with new screens, so
 * that nothing of the one before stays behind: no dialog, no menu, no text being
 * typed.
 */
export function AccountProvider({ opened, children }: AccountProviderProps) {
  const account = opened?.account ?? null
  const visits = useVisits(account)
  const { visit, session, isCurrent, isChanging, isFirstVisit } = visits
  const deleting = useDeletion(account, visits)
  const left = useLive(account?.session.left ?? nothing)
  const question = useLive(account?.session.question ?? nothing)
  const arrival = isFirstVisit ? (account?.session.arrival ?? null) : null
  const value = useMemo(
    () =>
      opened && {
        ...opened,
        arrival,
        deleting,
        isCurrent: () => isCurrent(opened.account.session.id),
      },
    [opened, arrival, deleting, isCurrent],
  )

  const renderPage = () => {
    if (isChanging) return null
    if (opened && question)
      return (
        <opened.screens.KeptAccountPage
          key={question.identity.person}
          {...question}
        />
      )
    if (opened && (left || deleting.deletion))
      return <opened.screens.AccountGone />
    return (
      <AccountVisit
        key={visit.number}
        sheet={opened && <opened.screens.AccountSheet key={session} />}
      >
        {children}
      </AccountVisit>
    )
  }
  return (
    <PageVisitContext value={visit}>
      <AccountContext value={value}>{renderPage()}</AccountContext>
    </PageVisitContext>
  )
}
