import type {
  NamedOffer,
  RefusedItem,
  SyncClient,
} from "@timecalendar/client-core/sync"
import { useEffect, useState } from "react"

import { recordUnknownError } from "@/firebase"

import { useAccount } from "./account-context"
import { isSignedIn } from "./is-signed-in"
import { isForStudent } from "./refused"

const NOTHING: readonly never[] = []

/** A list the client reads from the storage, read again after each change. */
function useClientList<T>(
  read: (client: SyncClient) => Promise<readonly T[]>,
  /** Without an account, no screen pays for a reading. */
  isNeeded: boolean,
): readonly T[] | null {
  const { client } = useAccount()
  const [shown, setShown] = useState<{
    client: SyncClient
    items: readonly T[]
  } | null>(null)

  useEffect(() => {
    if (!isNeeded) return undefined
    let last = 0
    let isGone = false
    const load = async () => {
      last += 1
      const own = last
      try {
        const items = await read(client)
        // An older read may answer after a newer one.
        if (!isGone && own === last) setShown({ client, items })
      } catch (error) {
        recordUnknownError(error, "account/client-list")
      }
    }
    void load()
    const unsubscribe = client.subscribe(() => void load())
    return () => {
      isGone = true
      unsubscribe()
    }
  }, [client, read, isNeeded])

  if (!isNeeded) return NOTHING
  return shown?.client === client ? shown.items : null
}

const readOffers = (client: SyncClient) => client.listOffers()
const readRefused = async (client: SyncClient) =>
  (await client.listRefused()).filter(isForStudent)

/** The texts thrown away by a deletion, the oldest first. Null until read. */
export function useOffers(): readonly NamedOffer[] | null {
  const { state } = useAccount()
  return useClientList(readOffers, isSignedIn(state))
}

/** The items the account refused, for a reason the student can read. */
export function useRefused(): readonly RefusedItem[] | null {
  const { state } = useAccount()
  return useClientList(readRefused, isSignedIn(state) && state.refused > 0)
}
