import { getNotInAccount } from "@timecalendar/client-core/sync"
import type { Backend } from "../../calendar/store/workspaceBackend"
import type { AccountRows } from "../store/accountRows"
import { AccountGoneError } from "../store/accountStore"

// The pages that keep an account in memory. Nothing of it may be written in the
// browser, so each one holds a lock whose name says of whom it is and how many
// items it has not sent. A page that sleeps still holds its lock: it counts in
// the warning of a sign-out, and taking the lock away ends it.

const PREFIX = "tc-web-memory"

type Page = { name: string; id: string; unsent: number }

async function readPages(person: string, except?: string): Promise<Page[]> {
  const { held = [] } = await navigator.locks.query()
  return held.flatMap(({ name = "" }) => {
    if (!name.startsWith(PREFIX)) return []
    const [owner, id, unsent] = JSON.parse(name.slice(PREFIX.length)) as [
      string,
      string,
      number,
    ]
    return owner === person && id !== except ? [{ name, id, unsent }] : []
  })
}

const sumOf = (pages: readonly Page[]) =>
  pages.reduce((sum, { unsent }) => sum + unsent, 0)

/** The items that the other pages of `person` would lose with a sign-out. */
export const countUnsent = async (person: string, except?: string) =>
  sumOf(await readPages(person, except))

/**
 * Ends the other pages of `person`. Resolves to null once none is left, or to
 * the number of items not sent when it is above the one that was `confirmed`.
 */
export async function endPages(
  person: string,
  confirmed: number,
  except?: string,
): Promise<number | null> {
  let ended = 0
  for (;;) {
    const pages = await readPages(person, except)
    const unsent = sumOf(pages)
    if (ended + unsent > confirmed) return unsent
    if (pages.length === 0) return null
    ended += unsent
    for (const { name } of pages)
      await navigator.locks.request(name, { steal: true }, () => {})
  }
}

export type MemoryPage = {
  id: string
  rows: Backend<AccountRows>
  /** The items that nobody but this page has. */
  unsent: () => number
  /** Ends this page when another one took its lock, also while it slept. */
  check: () => Promise<void>
  close: () => void
}

/** Makes this page known. No edit in `rows` is confirmed before it is counted. */
export async function openMemoryPage(
  person: string,
  rows: Backend<AccountRows>,
  onEnded: () => void,
): Promise<MemoryPage> {
  const id = crypto.randomUUID()
  let current: { name: string; unsent: number; release: () => void } | null =
    null
  let isEnded = false
  let isClosed = false
  const end = () => {
    if (isEnded || isClosed) return
    isEnded = true
    onEnded()
  }
  const hold = async (unsent: number) => {
    // The rows are then only read, to know what to give back.
    if (isClosed) return
    const name = PREFIX + JSON.stringify([person, id, unsent])
    const previous = current
    if (!isEnded && previous?.name !== name) {
      await new Promise<void>((resolve, reject) => {
        const lock = { name, unsent, release: () => {} }
        const request = navigator.locks.request(name, () => {
          current = lock
          resolve()
          return new Promise<void>((release) => (lock.release = release))
        })
        request.catch((error: unknown) => {
          reject(new Error("No lock", { cause: error }))
          // The lock of a number of before is no longer the one of this page.
          if (current === lock) end()
        })
      })
      previous?.release()
    }
    if (isEnded || isClosed) current?.release()
    if (isEnded) throw new AccountGoneError()
  }
  await hold(0)
  return {
    id,
    rows: {
      ...rows,
      transaction: (work) =>
        rows.transaction(async (tables) => {
          const result = await work(tables)
          await hold(getNotInAccount(await tables.all("queue")).count)
          return result
        }),
    },
    unsent: () => current?.unsent ?? 0,
    check: async () => {
      const mine = current
      const { held = [] } = await navigator.locks.query()
      const isMine = held.some(({ name }) => name === mine?.name)
      if (current === mine && !isMine) end()
    },
    close: () => {
      isClosed = true
      current?.release()
    },
  }
}
