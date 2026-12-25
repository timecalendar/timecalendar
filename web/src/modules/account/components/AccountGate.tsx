import { type ReactNode, useEffect, useState } from "react"
import { openAccount } from "../data/accountSource"
import { AccountProvider, type OpenedAccount } from "./AccountProvider"

/** Opens the account of this page. Its screens are downloaded only for one. */
export function AccountGate({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<OpenedAccount | null>(null)

  useEffect(() => {
    let isCurrent = true
    const open = async () => {
      const account = await openAccount()
      if (!account) return
      const screens = await import("../screens")
      if (isCurrent) setOpened({ account, screens })
    }
    open().catch((error: unknown) => {
      // The calendar works without it. The name only: a message can quote data.
      const name = error instanceof Error ? error.name : typeof error
      console.error(`[account] open: ${name}`)
    })
    return () => {
      isCurrent = false
    }
  }, [])

  return <AccountProvider opened={opened}>{children}</AccountProvider>
}
