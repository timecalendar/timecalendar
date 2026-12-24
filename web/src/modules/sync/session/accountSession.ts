import { create } from "zustand"
import type { SyncStorage } from "@timecalendar/client-core/sync"
import {
  markOutdated,
  openBackend,
  switchWorkspace,
} from "../../calendar/store/calendarStore"
import { openLocalDatabase } from "../../calendar/store/localDatabase"
import { failureOf, reportStoreError } from "../../calendar/store/storeErrors"
import {
  type Backend,
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import { engine } from "../engine"
import { openAccountDatabase } from "../store/accountDatabase"
import type { AccountRows } from "../store/accountRows"
import { type AccountStore, createAccountStore } from "../store/accountStore"
import { removeDatabase } from "../store/databaseRemoval"
import {
  type AccountMarker,
  type BeforeAccount,
  readAccountDatabase,
  readAccountMarker,
  writeAccountMarker,
} from "./accountMarker"
import {
  createBlankWorkspace,
  eraseBefore,
  giveBack,
  isAsideTooOld,
  readBeforeAccount,
} from "./beforeAccount"
import { withLock } from "./withLock"

// Where the data of an account lives in this browser, from the sign-in to the
// sign-out. With the box ticked, in a database of its own; without, in memory,
// and then nothing at all is written in the browser.

/** Why the page shows no account any more. */
export type LeftBecause = "signedOut" | "otherAccount"

export type AccountSession = {
  /** For the engine. Null when this page shows no account. */
  storage: SyncStorage | null
  /** The page is empty and says why, until `closeLeft`. */
  left: LeftBecause | null
}

export const useAccountSession = create<AccountSession>()(() => ({
  storage: null,
  left: null,
}))
const { setState } = useAccountSession

type Account = AccountStore & {
  /** Null in memory. */
  database: string | null
}

/** The account that this page shows. */
let shown: Account | null = null

/** Tells the pages that keep their account in memory. */
const CHANNEL = "tc-web-account"

/** While no other page of this browser signs in, signs out or cleans up. */
const alone = <R>(work: () => Promise<R>) =>
  withLock("tc-web-account", 10_000, work)

const openRows = (database: string, onGone: () => void) =>
  openAccountDatabase(database, markOutdated, onGone)

const createStore = (
  rows: Backend<AccountRows>,
  keeps: SyncStorage["keeps"],
  onGone: () => void,
) =>
  createAccountStore(rows, {
    keeps,
    onGone,
    queueEdit: (...edit) => engine.queueEdit(...edit),
  })

async function openKept(
  database: string,
  writes?: TableWrites,
): Promise<Account> {
  const onGone = () => leaveIfShown(database)
  const rows = await openRows(database, onGone)
  const store = createStore(rows, "device", onGone)
  try {
    if (writes) await store.begin(writes)
  } catch (error) {
    rows.close()
    throw error
  }
  return { ...store, database }
}

async function openInMemory(
  keeps: "nothing" | "blocked",
  writes: TableWrites = new Map(),
): Promise<Account> {
  const store = createStore(createMemoryBackend(), keeps, () => {})
  await store.begin(writes)
  return { ...store, database: null }
}

/** Makes `account` the one of this page. */
function present(account: Account): WorkspaceBackend {
  const { storage, workspace } = account
  shown = account
  const channel =
    account.database === null && "BroadcastChannel" in window
      ? new BroadcastChannel(CHANNEL)
      : null
  channel?.addEventListener("message", () => void emptyTab("signedOut"))
  setState({ storage, left: null })
  return {
    ...workspace,
    account: {
      leavesNoTrace: storage.keeps !== "device",
      keptIn: readAccountDatabase(),
      leave: () => void emptyTab("signedOut"),
    },
    close: () => {
      channel?.close()
      workspace.close()
      if (shown === account) shown = null
    },
  }
}

/** Empties this page: no edit under way can reach the browser after it. */
export async function emptyTab(left: LeftBecause) {
  if (!shown) return
  shown = null
  setState({ storage: null, left })
  await switchWorkspace(() => Promise.resolve(createBlankWorkspace()))
}

const leaveIfShown = (database: string) => {
  if (shown?.database === database) void emptyTab("signedOut")
}

/** The student read why the page is empty: shows what this browser has. */
export async function closeLeft() {
  setState({ left: null })
  await switchWorkspace()
}

const updateMarker = (change: (marker: AccountMarker) => AccountMarker) =>
  writeAccountMarker(
    change(readAccountMarker() ?? { account: null, leftovers: [] }),
  )

/** Creates the account's database with what this browser holds. */
const createKept = (previous: WorkspaceBackend | null) =>
  alone(async () => {
    // Another tab did it meanwhile.
    const kept = readAccountDatabase()
    if (kept) return openKept(kept)
    await finishLeaving(null)
    const own =
      previous && !previous.account
        ? previous
        : await openLocalDatabase(markOutdated).catch(() =>
            createMemoryBackend(),
          )
    const writes = await readBeforeAccount(own)
    if (own !== previous) own.close()
    const database = `tc-account-${crypto.randomUUID()}`
    try {
      // To delete, until all of it is there: the page can close in the middle.
      updateMarker(({ account, leftovers }) => ({
        account,
        leftovers: [...leftovers, database],
      }))
      const account = await openKept(database, writes)
      updateMarker(({ leftovers }) => ({
        account: { database, since: new Date().toISOString() },
        leftovers: leftovers.filter((name) => name !== database),
      }))
      return account
    } catch (error) {
      await removeLeftovers()
      if (failureOf(error) !== "failed") throw error
      reportStoreError("open account", error)
      return openInMemory("blocked", writes)
    }
  })

/**
 * After a sign-in: this page shows the account, and `useAccountSession` has its
 * storage for the engine. With `keep`, it starts with what this browser holds,
 * and a page that opens later finds it. Without, it starts empty, and what this
 * browser holds stays hidden and untouched.
 *
 * Rejects, with nothing changed, when the browser has no room for it.
 */
export async function openAccount({ keep }: { keep: boolean }) {
  const failures: unknown[] = []
  await switchWorkspace(async (previous) => {
    if (!keep) return present(await openInMemory("nothing"))
    try {
      return present(await createKept(previous))
    } catch (error) {
      reportStoreError("open account", error)
      failures.push(error)
      return openBackend()
    }
  })
  if (failures.length > 0) throw failures[0]
}

const removeLeftovers = () =>
  Promise.all(
    (readAccountMarker()?.leftovers ?? []).map(async (database) => {
      if (await removeDatabase(database))
        updateMarker(({ account, leftovers }) => ({
          account,
          leftovers: leftovers.filter((name) => name !== database),
        }))
    }),
  )

const markAsideErased = () =>
  updateMarker(({ account, leftovers }) => ({
    account: account && { ...account, isAsideErased: true },
    leftovers,
  }))

/** The account to erase; null when the browser cannot open it any more. */
async function openToErase(database: string, open: Account | null) {
  if (open?.database === database) return open
  try {
    const rows = await openRows(database, () => {})
    return createStore(rows, "device", () => {})
  } catch (error) {
    reportStoreError("open account", error)
    return null
  }
}

/** Does what is left of a sign-out. Each step can be done again. */
async function finishLeaving(open: Account | null) {
  const account = readAccountMarker()?.account
  if (!account?.leaving) return
  const { database, leaving, isAsideErased } = account
  if (leaving === "erase" && !isAsideErased) {
    await eraseBefore()
    // Only once: a student can add calendars here before the end of this.
    markAsideErased()
  }
  const store = await openToErase(database, open)
  try {
    const unjoined = leaving === "putBack" && (await store?.readUnjoined())
    if (unjoined) await giveBack(unjoined)
    await store?.clear()
  } finally {
    store?.workspace.close()
  }
  updateMarker(({ leftovers }) => ({
    account: null,
    leftovers: [...leftovers, database],
  }))
  await removeLeftovers()
}

/**
 * Signs this browser out, once the session is over: the account's rows are
 * erased, then its database, and every other page empties itself. `before` says
 * what becomes of what this browser held before: `erase` when it was given to
 * the account, `putBack` to have it again. In memory nothing was given, so it
 * comes back as it was.
 */
export async function leaveAccount({ before }: { before: BeforeAccount }) {
  const account = shown
  const isKept = account?.storage.keeps !== "nothing"
  shown = null
  if (isKept)
    updateMarker(({ account: kept, leftovers }) => ({
      account: kept && { ...kept, leaving: kept.leaving ?? before },
      leftovers,
    }))
  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel(CHANNEL)
    channel.postMessage("signedOut")
    channel.close()
  }
  setState({ storage: null, left: "signedOut" })
  await switchWorkspace(async () => {
    try {
      if (isKept) await alone(() => finishLeaving(account))
      // Given to the account, which only this page held.
      if (account?.storage.keeps === "blocked" && before === "erase")
        await eraseBefore()
    } catch (error) {
      // The next page that opens finishes it, before it shows anything.
      reportStoreError("sign out", error)
    }
    return createBlankWorkspace()
  })
}

/** Once 30 days have passed, what this browser held before is erased. */
async function eraseOldAside() {
  const account = readAccountMarker()?.account
  if (!account || account.isAsideErased || account.leaving) return
  if (!isAsideTooOld(account.since)) return
  await eraseBefore()
  markAsideErased()
}

/**
 * When a page opens: the account kept in this browser, or null when it has none.
 * A sign-out that another page did not finish is finished first.
 */
export async function resumeAccount(): Promise<WorkspaceBackend | null> {
  if (readAccountMarker()?.account?.leaving)
    await alone(() => finishLeaving(null))
  const clean = () =>
    alone(async () => {
      await eraseOldAside()
      await removeLeftovers()
    }).catch((error: unknown) => reportStoreError("clean", error))
  const database = readAccountDatabase()
  if (!database) {
    void clean()
    return null
  }
  let account: Account
  try {
    account = await openKept(database)
  } catch (error) {
    // The account has everything but the edits not sent, which stay here.
    reportStoreError("open account", error)
    return present(await openInMemory("blocked"))
  }
  void clean()
  if (await account.isThere()) return present(account)
  // The browser erased it: there is nothing to give back or to erase.
  account.workspace.close()
  updateMarker(({ leftovers }) => ({
    account: null,
    leftovers: [...leftovers, database],
  }))
  return null
}
