import type {
  NamedOffer,
  RefusedItem,
  SyncClient,
  SyncState,
} from "@timecalendar/client-core/sync"
import { useEffect, useState } from "react"

import { recordUnknownError } from "@/firebase"

import { useAccount } from "./account-context"
import { isSignedIn } from "./is-signed-in"
import { isForStudent } from "./refused"

const NOTHING: readonly never[] = []

/** The lists on the screen, to read them again. */
const reads = new Set<() => void>()

/**
 * The client only tells a change of its state. Without an account, a text that is
 * restored or closed changes none: whoever did it says so.
 */
export const readListsAgain = (): void => {
  for (const read of reads) read()
}

/**
 * Whose data the phone shows. A list belongs to one of them: what one student may read
 * is not for the next one.
 */
const getOwner = (state: SyncState): string =>
  isSignedIn(state) ? `account ${state.supportCode}` : state.status

/** A list the client reads from the storage, read again after each change. */
function useClientList<T>(
  read: (client: SyncClient) => Promise<readonly T[]>,
  /** Otherwise no screen pays for a reading. */
  isNeeded: (state: SyncState) => boolean,
  /** Whether the screen tells an empty list from one that is not read yet. */
  isEmptySaid: boolean,
): readonly T[] | null {
  const { client, state } = useAccount()
  const owner = getOwner(state)
  const isRead = isNeeded(state)
  const [shown, setShown] = useState<{
    client: SyncClient
    owner: string
    items: readonly T[]
  } | null>(null)

  useEffect(() => {
    if (!isRead) return undefined
    let last = 0
    let isGone = false
    let isEmptyShown = !isEmptySaid
    const load = async () => {
      last += 1
      const own = last
      try {
        const items = await read(client)
        // An older read may answer after a newer one.
        if (isGone || own !== last) return
        // Most often there is nothing, and that is worth no other draw.
        if (isEmptyShown && items.length === 0) return
        isEmptyShown = items.length === 0
        setShown({ client, owner, items })
      } catch (error) {
        recordUnknownError(error, "account/client-list")
      }
    }
    const start = () => void load()
    start()
    reads.add(start)
    const unsubscribe = client.subscribe(start)
    return () => {
      isGone = true
      reads.delete(start)
      unsubscribe()
      // An account that comes back starts with nothing too.
      setShown(null)
    }
  }, [client, owner, isRead, read, isEmptySaid])

  if (!isRead) return NOTHING
  // Compared here as well: the first draw of a new owner comes before the cleanup.
  return shown?.client === client && shown.owner === owner ? shown.items : null
}

const readOffers = (client: SyncClient) => client.listOffers()
const readRefused = async (client: SyncClient) =>
  (await client.listRefused()).filter(isForStudent)

/** The texts follow the data of the phone: they outlive the account on it. */
const mayHaveOffers = (state: SyncState) =>
  isSignedIn(state) ||
  state.status === "signedOut" ||
  state.status === "accountDeleted"
const hasRefused = (state: SyncState) => isSignedIn(state) && state.refused > 0

/** The texts thrown away by a deletion, the oldest first. Null: none was found. */
export function useOffers(): readonly NamedOffer[] | null {
  return useClientList(readOffers, mayHaveOffers, false)
}

/** The items the account refused, for a reason the student can read. Null until read. */
export function useRefused(): readonly RefusedItem[] | null {
  return useClientList(readRefused, hasRefused, true)
}
