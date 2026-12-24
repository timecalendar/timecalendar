import { useEffect } from "react"
import { AppState } from "react-native"

import { onOnlineRegained } from "@/api/query-managers"
import { useAccount } from "@/features/account/data/account-context"

import { watchDeletedAccount } from "./deletion"
import { endSessions } from "./session-endings"

/**
 * Ends on the server the sessions that ended here without a network: when the app
 * starts, when the network is back, and when the student returns.
 * It also ends the one of an account that was deleted elsewhere.
 */
export function useSessionEndings(): void {
  const { client } = useAccount()
  useEffect(() => watchDeletedAccount(client), [client])
  useEffect(() => {
    void endSessions()
    const stopOnline = onOnlineRegained(() => void endSessions())
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") void endSessions()
    })
    return () => {
      stopOnline()
      appState.remove()
    }
  }, [])
}
