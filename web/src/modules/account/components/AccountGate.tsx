import { type ReactNode, useEffect, useState } from "react"
import { i18n, loadNamespaces } from "@/lib/i18n"
import {
  hasAccountSignal,
  readSignedIn,
} from "@/modules/sync/session/accountMarker"
import { hasLocks } from "@/modules/sync/session/withLock"
import { openAccount } from "../data/accountSource"
import { AccountProvider, type OpenedAccount } from "./AccountProvider"

/** Opens the account of this page. Its screens are downloaded only for one. */
export function AccountGate({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<OpenedAccount | null>(null)

  useEffect(() => {
    let isCurrent = true
    const open = async () => {
      const hasKnownAccount =
        hasLocks() && (hasAccountSignal() || readSignedIn() !== null)
      const lng = i18n.language.startsWith("en") ? "en" : "fr"
      const screensModule = hasKnownAccount ? import("../screens") : null
      screensModule?.catch(() => undefined)
      const localesLoad = hasKnownAccount
        ? loadNamespaces(lng, ["account", "accountDeletion"])
        : null
      localesLoad?.catch(() => undefined)
      const account = await openAccount()
      if (!account) return
      const [screens] = await Promise.all([
        screensModule ?? import("../screens"),
        localesLoad ?? loadNamespaces(lng, ["account", "accountDeletion"]),
      ])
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
