import { type ReactNode, useMemo, useSyncExternalStore } from "react"
import { PageVisitContext } from "@/lib/pageVisit"
import { useChoosing } from "../business/useChoosing"
import { useDeletion } from "../business/useDeletion"
import { useVisit } from "../business/useVisit"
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
 * first, a page replaces the calendar until the student loads it again.
 */
export function AccountProvider({ opened, children }: AccountProviderProps) {
  const account = opened?.account ?? null
  const visit = useVisit(account)
  const deleting = useDeletion(account)
  const choosing = useChoosing(account)
  const left = useLive(account?.session.left ?? nothing)
  const question = useLive(account?.session.question ?? nothing)
  const value = useMemo(
    () => opened && { ...opened, deleting, choosing },
    [opened, deleting, choosing],
  )

  const renderPage = () => {
    if (opened && question)
      return <opened.screens.KeptAccountPage {...question} />
    if (opened && (left || deleting.deletion))
      return <opened.screens.AccountGone />
    return (
      <AccountVisit sheet={opened && <opened.screens.AccountSheet />}>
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
