import { create } from "zustand"
import type { SyncStorage } from "@timecalendar/client-core/sync"
import {
  openBackend,
  openWorkspace,
  switchWorkspace,
} from "../../calendar/store/calendarStore"
import { failureOf, reportStoreError } from "../../calendar/store/storeErrors"
import {
  createMemoryBackend,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import type { Ending } from "../store/accountRows"
import { AccountGoneError, type AccountStore } from "../store/accountStore"
import { type KeptAccount, readAccountDatabase } from "./accountMarker"
import { type Return, takeBack } from "./beforeAccount"
import {
  cleanUp,
  createStore,
  endKept,
  findKept,
  openKeptOf,
  openShown,
  settleKept,
  withLocal,
} from "./keptAccounts"
import {
  countUnsent,
  endPages,
  type MemoryPage,
  openMemoryPage,
} from "./memoryPages"
import { hasLocks } from "./withLock"

// The account that this page shows, from the sign-in to the sign-out. Its data
// is in a database of its own with the box ticked (`keptAccounts.ts`); without,
// it is in memory, and nothing at all is written in the browser.
//
// There is one `OpenAccount` per opened session. Whatever was started for one
// acts on that one alone, however late it ends.

/** Why the page shows no account any more. */
export type LeftBecause = "signedOut" | "otherAccount"

/** What becomes of the data that this browser held before the account. */
export type BeforeAccount = "erase" | "putBack"

export type LeaveResult =
  | { status: "left" }
  /** Some data is still in this browser: `leave` again, or `closeLeft`. */
  | { status: "notCleaned" }
  /** Nothing was done: the other pages would lose more than was confirmed. */
  | { status: "ask"; elsewhere: number }

export type OpenAccount = {
  /** Another one for each opened session, also of the same person. */
  readonly id: string
  /** `SignInIdentity.person`. */
  readonly person: string
  /** For the engine. Finds nothing once this session is over in this page. */
  readonly storage: SyncStorage
  /** Whether this page still shows it. */
  readonly isOpen: () => boolean
  /** The items not sent that other pages have, and no queue of this one. */
  readonly countElsewhere: () => Promise<number>
  /**
   * Signs this browser out, once the session is over: the page is empty at
   * once, then the data goes. `before` is `erase` when what this browser held
   * was given to the account, `putBack` to have it again. `elsewhere` is the
   * number of `countElsewhere` that the student read. Can be called again.
   */
  readonly leave: (options: {
    before: BeforeAccount
    elsewhere?: number
  }) => Promise<LeaveResult>
  /** Somebody else signed in: the data waits here, closed, for its owner. */
  readonly giveWay: () => Promise<void>
}

export type AccountSession = {
  /** Null when this page shows no account. */
  account: OpenAccount | null
  /** The page is empty and says why, until `closeLeft`. */
  left: LeftBecause | null
  /** Items that only this page had, when its session was ended for it. */
  lost: number
}

/** `account.id` tells that the session changed. */
export const useAccountSession = create<AccountSession>()(() => ({
  account: null,
  left: null,
  lost: 0,
}))
const { setState, getState } = useAccountSession

/** Without it, this browser can only have a calendar without an account. */
export const canOpenAccount = () => hasLocks()

/** The last sign-out of this page, while some of its data is still here. */
let unfinished: (() => Promise<LeaveResult>) | null = null
/** What the browser refused to take back, for the workspace of this visit. */
let forThisVisit: Return | null = null

type Opened = {
  person: string
  store: AccountStore
  /** Null when this browser keeps nothing of the account. */
  kept: KeptAccount | null
  /** Set for an account in memory. */
  page: MemoryPage | null
  /** What an account in memory started with. */
  copied?: TableWrites
}

/** Ends the account of `opened` in this browser, whatever the page shows. */
async function clean(
  { store, kept, copied }: Opened,
  how: Ending | "signOut",
): Promise<LeaveResult> {
  try {
    if (kept) await endKept(kept, how)
    else if (copied) {
      const { status, rows } = await store.end(how)
      const isErased = status !== "putBack"
      const back: Return = {
        database: null,
        rows: isErased ? new Map() : rows,
        copied,
        withBlock: isErased,
      }
      await withLocal((local) => takeBack(local, back)).catch(
        (error: unknown) => {
          if (isErased) throw error
          forThisVisit = back
        },
      )
    }
    return { status: "left" }
  } catch (error) {
    // The next page that opens tries again, before it shows anything.
    reportStoreError("sign out", error)
    return { status: "notCleaned" }
  }
}

/** Shows an account in this page; null when there is none. */
async function present(
  open: (onGone: () => void) => Promise<Opened | null>,
): Promise<WorkspaceBackend | null> {
  const opened = await open(() => void empty("signedOut"))
  if (!opened) return null
  const { person, store, kept, page } = opened

  /** Empties the page: no edit under way can reach the browser after it. */
  async function empty(left: LeftBecause, lost = opened?.page?.unsent() ?? 0) {
    if (!isOpen()) return
    setState({ account: null, left, lost })
    await switchWorkspace(() =>
      Promise.resolve({
        ...createMemoryBackend(),
        // An edit made here would be gone with the message.
        transaction: () => Promise.reject(new AccountGoneError()),
        account: { leavesNoTrace: true, check: () => {} },
      }),
    )
  }
  const account: OpenAccount = {
    id: crypto.randomUUID(),
    person,
    storage: store.storage,
    isOpen: () => isOpen(),
    countElsewhere: async () =>
      (await countUnsent(person, page?.id)) + ((await alsoKept())?.unsent ?? 0),
    leave: async ({ before, elsewhere = 0 }) => {
      const other = await alsoKept()
      const unsent = other?.unsent ?? 0
      const more = await endPages(person, elsewhere - unsent, page?.id)
      if (more !== null) return { status: "ask", elsewhere: more + unsent }
      await empty("signedOut", 0)
      let result = await clean(opened, before)
      // `before` is what this page knows of its own account, not of that one.
      if (other && result.status === "left")
        result = await clean({ ...opened, kept: other.kept }, "signOut")
      unfinished =
        result.status === "left"
          ? null
          : () => account.leave({ before, elsewhere })
      return result
    },
    giveWay: async () => {
      await empty("otherAccount")
      await clean(opened, "hold")
    },
  }
  const isOpen = () => getState().account === account
  /** This page keeps nothing, and another one of this student does. */
  const alsoKept = async () =>
    kept ? null : findKept(person).catch(() => null)
  setState(({ left, lost }) => ({
    account,
    left: null,
    lost: left === "otherAccount" ? lost : 0,
  }))

  const isShared = kept !== null && page === null
  return {
    ...store.workspace,
    account: {
      leavesNoTrace: !isShared,
      check: async () => {
        if (page) return page.check()
        const isThere =
          readAccountDatabase() === kept?.database &&
          (await store.readStatus()) === "open"
        if (!isThere) await empty("signedOut")
      },
    },
    close: () => {
      page?.close()
      store.close()
      if (isOpen()) setState({ account: null })
    },
  }
}

async function openInMemory(
  person: string,
  keeps: "nothing" | "blocked",
  onGone: () => void,
  { kept = null, copied }: Pick<Partial<Opened>, "kept" | "copied"> = {},
): Promise<Opened> {
  const page = await openMemoryPage(person, createMemoryBackend(), onGone)
  const store = createStore(page.rows, keeps, onGone)
  await store.begin(copied ?? new Map())
  return { person, store, page, kept, copied }
}

/**
 * After the sign-in of `person`: this page shows the account, and
 * `useAccountSession` has it for the engine. With `keep`, it starts with what
 * this browser holds, and a page that opens later finds it. Without, it starts
 * empty, and what this browser holds stays hidden and untouched. An account of
 * this person that is already kept here is opened again in both cases: it can
 * have edits that were never sent. The one that this page shows stays as it is.
 *
 * Rejects, with nothing changed, when the browser has no room for it.
 */
export async function openAccount({
  keep,
  person,
}: {
  keep: boolean
  person: string
}) {
  if (!canOpenAccount()) throw new Error("This browser has no locks")
  if (getState().account) await (await openWorkspace()).backend.account?.check()
  const shown = getState().account
  if (shown?.person === person) return
  // Its data waits for its owner, and nothing of it ends the next session.
  await shown?.giveWay()
  const failures: unknown[] = []
  await switchWorkspace(async (previous) => {
    let copied: TableWrites | undefined
    const open = async (onGone: () => void): Promise<Opened> => {
      try {
        const onCopied = (writes: TableWrites) => (copied = writes)
        const options = { keep, previous, onGone, onCopied }
        const account = await openKeptOf(person, options)
        if (account) return { person, page: null, ...account }
      } catch (error) {
        if (keep && failureOf(error) !== "failed") throw error
        reportStoreError("open account", error)
      }
      const keeps = keep ? "blocked" : "nothing"
      return openInMemory(person, keeps, onGone, { copied })
    }
    try {
      return (await present(open))!
    } catch (error) {
      reportStoreError("open account", error)
      failures.push(error)
      return openBackend()
    }
  })
  if (failures.length > 0) throw failures[0]
}

/**
 * The student read why the page is empty: shows what this browser has. While a
 * sign-out is not cleaned it tries again, and the page stays empty if it fails.
 */
export async function closeLeft(): Promise<LeaveResult> {
  const result = (await unfinished?.()) ?? { status: "left" }
  if (result.status !== "left") return result
  setState({ left: null, lost: 0 })
  await switchWorkspace(async () => {
    const workspace = await openBackend()
    if (forThisVisit && !workspace.account)
      await takeBack(workspace, { ...forThisVisit, copied: undefined })
    forThisVisit = null
    return workspace
  })
  return result
}

/**
 * When a page opens: the account kept in this browser, or null when it has none.
 * With `isInterrupted`, what another page left in the middle is finished first.
 */
export async function resumeAccount({ isInterrupted = false } = {}) {
  if (isInterrupted) await settleKept()
  const workspace = await present(async (onGone) => {
    const found = await openShown(onGone)
    if (!found) return null
    const { kept, store } = found
    const { person } = kept
    // The account has everything but the edits not sent, which stay here.
    return store
      ? { person, kept, store, page: null }
      : openInMemory(person, "blocked", onGone, { kept })
  })
  void cleanUp()
  return workspace
}
