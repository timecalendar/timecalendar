import { Dexie } from "dexie"
import {
  getNotInAccount,
  type SyncStorage,
} from "@timecalendar/client-core/sync"
import { markOutdated } from "../../calendar/store/calendarStore"
import { readGiven } from "../../calendar/store/givenToAccount"
import { openLocalDatabase } from "../../calendar/store/localDatabase"
import { reportStoreError } from "../../calendar/store/storeErrors"
import {
  type Backend,
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import { engine } from "../engine"
import { openAccountDatabase } from "../store/accountDatabase"
import type { AccountRows, Ending } from "../store/accountRows"
import {
  type AccountStore,
  createAccountStore,
  isAsideTooOld,
} from "../store/accountStore"
import { removeDatabase } from "../store/databaseRemoval"
import {
  type KeptAccount,
  readAccountMarker,
  updateAccountMarker,
} from "./accountMarker"
import { giveToAccount, takeBack } from "./beforeAccount"
import { withLock } from "./withLock"

// The accounts whose data stays in this browser, one database each. Everything
// here names its database, so a piece of work that comes late does nothing to
// the account of somebody else. How an account ends is written in its own
// database first: whatever stops after that, the next page finishes it.

type OpenKept = { kept: KeptAccount; store: AccountStore }

/** While no other page of this browser opens, ends or cleans up an account. */
const alone = <R>(work: () => Promise<R>) =>
  withLock("tc-web-account", 10_000, work)

const readKept = () => readAccountMarker()?.account ?? null
const readHeld = () => readAccountMarker()?.held ?? []

export const createStore = (
  rows: Backend<AccountRows>,
  keeps: SyncStorage["keeps"],
  onGone?: () => void,
) =>
  createAccountStore(rows, {
    keeps,
    onGone,
    queueEdit: (...edit) => engine.queueEdit(...edit),
  })

const openStore = async (database: string, onGone = () => {}) =>
  createStore(
    await openAccountDatabase(database, markOutdated, onGone),
    "device",
    onGone,
  )

/** Runs `work` on the rows of an account, whether a page shows it or not. */
async function withStore<R>(
  database: string,
  work: (store: AccountStore) => Promise<R>,
) {
  const store = await openStore(database)
  try {
    return await work(store)
  } finally {
    store.close()
  }
}

/** Runs `work` on what this browser has without an account. */
export async function withLocal<R>(
  work: (local: WorkspaceBackend) => Promise<R>,
) {
  const local = await openLocalDatabase(() => {})
  try {
    return await work(local)
  } finally {
    local.close()
  }
}

const removeLeftovers = () =>
  Promise.all(
    (readAccountMarker()?.leftovers ?? []).map(async (database) => {
      if (await removeDatabase(database))
        updateAccountMarker(({ leftovers }) => ({
          leftovers: leftovers.filter((name) => name !== database),
        }))
    }),
  )

/**
 * Ends an account here. Each step can be done again, and rejecting means that
 * some of its data can still be there.
 */
async function finish(kept: KeptAccount, how: Ending | "signOut") {
  const { database } = kept
  const isHeld = await withStore(database, async (store) => {
    const { status, rows } = await store.end(how)
    const isErased = status === "gone" ? how === "erase" : status !== "putBack"
    await withLocal((local) =>
      takeBack(local, {
        database,
        rows: isErased ? new Map() : rows,
        withBlock: isErased,
      }),
    )
    if (status === "hold") return true
    await store.clear()
    return false
  })
  // Nothing of it is left to read: the rest is only tidying up.
  try {
    updateAccountMarker(({ account, held, leftovers }) => {
      const others = held.filter((one) => one.database !== database)
      return {
        account: account?.database === database ? null : account,
        held: isHeld ? [...others, kept] : others,
        leftovers: isHeld ? leftovers : [...new Set([...leftovers, database])],
      }
    })
    await removeLeftovers()
  } catch (error) {
    reportStoreError("clean", error)
  }
}

/** Ends an account; rejects while this browser still has data to erase. */
export const endKept = (kept: KeptAccount, how: Ending | "signOut") =>
  alone(() => finish(kept, how))

/** The account of `person` that is kept here, and its items not sent. */
export async function findKept(person: string) {
  const kept = readKept()
  if (kept?.person !== person) return null
  const unsent = await withStore(kept.database, async ({ storage }) => {
    const { queue } = await storage.read([])
    return getNotInAccount(queue).count
  })
  return { kept, unsent }
}

/** Finishes what a page that closed left in the middle. */
async function settle() {
  const kept = readKept()
  if (kept) {
    const status = await withStore(kept.database, (one) => one.readStatus())
    if (status !== "open")
      await finish(kept, status === "gone" ? "putBack" : status)
  }
  const given = await withLocal((local) => local.transaction(readGiven))
  if (!given || given.database === readKept()?.database) return
  // A page closed between the copy and the marker: all of it is there, or the
  // workspace never left.
  const status = (await Dexie.exists(given.database))
    ? await withStore(given.database, (one) => one.readStatus())
    : "gone"
  if (status === "open" && !readKept())
    updateAccountMarker(() => ({ account: { ...given } }))
  else await finish({ ...given }, "putBack")
}

export const settleKept = () => alone(settle)

/** Erases what is too old, in an account and in what this browser gave it. */
async function forgetAside(kept: KeptAccount, store: AccountStore) {
  const { database, since, isAsideErased } = kept
  const isOld = !isAsideErased && isAsideTooOld(since, new Date().toISOString())
  await store.forgetAside({ before: isOld })
  if (!isOld) return
  await withLocal((local) =>
    takeBack(local, {
      database,
      rows: new Map(),
      withBlock: true,
      staysGiven: true,
    }),
  )
  updateAccountMarker(({ account }) => ({
    account:
      account?.database === database
        ? { ...account, isAsideErased: true }
        : account,
  }))
}

/** For the accounts of others and the databases that could not be deleted. */
export const cleanUp = () =>
  alone(async () => {
    for (const held of readHeld())
      await withStore(held.database, (store) =>
        store.forgetAside({ before: false }),
      )
    await removeLeftovers()
  }).catch((error: unknown) => reportStoreError("clean", error))

async function openIfThere(kept: KeptAccount, onGone: () => void) {
  const store = await openStore(kept.database, onGone)
  if ((await store.readStatus()) !== "open") {
    store.close()
    return null
  }
  await forgetAside(kept, store).catch((error: unknown) =>
    reportStoreError("clean", error),
  )
  return { kept, store }
}

/**
 * The account that the pages show; null when there is none, and without a store
 * when the browser cannot open it.
 */
export async function openShown(
  onGone: () => void,
): Promise<OpenKept | { kept: KeptAccount; store: null } | null> {
  const kept = readKept()
  if (!kept) return null
  try {
    const account = await openIfThere(kept, onGone)
    if (account) return account
  } catch (error) {
    reportStoreError("open account", error)
    return { kept, store: null }
  }
  await settleKept()
  if (readKept()?.database === kept.database)
    throw new Error("The account did not leave")
  return openShown(onGone)
}

/** Another page got in between: it has the account that this one was opening. */
class TakenOverError extends Error {}

async function create(
  person: string,
  own: WorkspaceBackend,
  onGone: () => void,
  onCopied: (copied: TableWrites) => void,
): Promise<OpenKept> {
  const kept: KeptAccount = {
    database: `tc-account-${crypto.randomUUID()}`,
    person,
    since: new Date().toISOString(),
  }
  const writes = await giveToAccount(own, kept)
  onCopied(writes)
  let store: AccountStore | null = null
  try {
    store = await openStore(kept.database, onGone)
    await store.begin(writes)
    await own.transaction(async (tables) => {
      const given = await readGiven(tables)
      if (given?.database !== kept.database || readKept())
        throw new TakenOverError()
      // In the transaction: no other page takes the workspace back meanwhile.
      updateAccountMarker(() => ({ account: kept }))
    })
    return { kept, store }
  } catch (error) {
    await store?.clear().catch(() => undefined)
    store?.close()
    await removeDatabase(kept.database)
    await takeBack(own, { database: kept.database, rows: null }).catch(
      (failure: unknown) => reportStoreError("open account", failure),
    )
    throw error
  }
}

/** Opens again an account that this browser has, on hold or not. */
async function reopen(kept: KeptAccount, onGone: () => void) {
  updateAccountMarker(({ held }) => ({
    account: kept,
    held: held.filter(({ database }) => database !== kept.database),
  }))
  await withStore(kept.database, (store) => store.resume())
  const account = await openIfThere(kept, onGone)
  if (!account) await finish(kept, "putBack")
  return account
}

/**
 * After the sign-in of `person`: the account that this browser has of them, or
 * with `keep` a new one with what this browser holds. The one of somebody else
 * is put on hold. Null when there is nothing to keep.
 */
export async function openKeptOf(
  person: string,
  {
    keep,
    previous,
    onGone,
    onCopied,
  }: {
    keep: boolean
    previous: WorkspaceBackend | null
    onGone: () => void
    /** What the account would have received, even when it cannot be kept. */
    onCopied: (copied: TableWrites) => void
  },
): Promise<OpenKept | null> {
  try {
    return await alone(async () => {
      if (keep || readAccountMarker()) await settle()
      const shown = readKept()
      if (shown && shown.person !== person) await finish(shown, "hold")
      const theirs = [readKept(), ...readHeld()].find(
        (one) => one?.person === person,
      )
      const reopened = theirs && (await reopen(theirs, onGone))
      if (reopened || !keep) return reopened ?? null
      const isOwn = previous !== null && !previous.account
      const own = isOwn ? previous : await openOwn()
      try {
        return await create(person, own, onGone, onCopied)
      } finally {
        if (!isOwn) own.close()
      }
    })
  } catch (error) {
    if (!(error instanceof TakenOverError)) throw error
    return openKeptOf(person, { keep, previous, onGone, onCopied })
  }
}

const openOwn = (): Promise<WorkspaceBackend> =>
  openLocalDatabase(markOutdated).catch(() => createMemoryBackend())
