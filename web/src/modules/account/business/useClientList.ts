import type { SyncClient } from "@timecalendar/client-core/sync"
import { useEffect, useState } from "react"
import { useAccount } from "../data/accountContext"

/** A list the client reads from the storage, read again after each change. */
export function useClientList<T>(
  read: (client: SyncClient) => Promise<readonly T[]>,
): readonly T[] {
  const { client } = useAccount()
  const [items, setItems] = useState<readonly T[]>([])

  useEffect(() => {
    let last = 0
    const load = async () => {
      const current = ++last
      const answer = await read(client)
      if (current === last) setItems(answer)
    }
    // The list is an extra: when it cannot be read, the last one stays.
    const reload = () => void load().catch(() => undefined)
    reload()
    const unsubscribe = client.subscribe(reload)
    return () => {
      last = -1
      unsubscribe()
    }
  }, [client, read])

  return items
}

export const readOffers = (client: SyncClient) => client.listOffers()
export const readRefused = (client: SyncClient) => client.listRefused()
