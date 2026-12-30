import { Dexie } from "dexie"
import type {
  SignInIdentity,
  SyncStorage,
} from "@timecalendar/client-core/sync"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { markOutdated } from "../../calendar/store/calendarStore"
import { copiesOf } from "../../calendar/store/cutSubjects"
import {
  GIVEN_KEY,
  givenRow,
  type KeptAccount,
  readGiven,
} from "../../calendar/store/givenToAccount"
import {
  LEGACY_STORAGE_KEY,
  readLegacyBlock,
} from "../../calendar/store/legacyWorkspace"
import { openLocalDatabase } from "../../calendar/store/localDatabase"
import {
  ClosedCalendarError,
  reportStoreError,
} from "../../calendar/store/storeErrors"
import {
  readTransactionOf,
  type Backend,
  type ReadTableAccess,
  type TableWrites,
  type WorkspaceBackend,
} from "../../calendar/store/workspaceBackend"
import {
  keyOf,
  type SubjectRow,
  WORKSPACE_TABLES,
} from "../../calendar/store/workspaceRows"
import { writeWorkspace } from "../../calendar/store/workspaceWriter"
import { openAccountDatabase } from "../store/accountDatabase"
import { type AccountRows, type Ending, isSame } from "../store/accountRows"
import {
  type AccountState,
  type AccountStore,
  type AccountSummary,
  createAccountStore,
  isThere,
} from "../store/accountStore"
import { removeDatabase } from "../store/databaseRemoval"
import { dropSignal, hasAccountSignal, raiseSignal } from "./accountMarker"

// The account kept in this browser, in a database of its own. The row `given` of
// the browser's own database names it, and nothing else says that it is there.
//
// One transaction there makes it, and one ends it. Any page can finish what
// comes after, and what a page that closed left before is removed.

const PREFIX = "tc-account-"
const ASIDE_DAYS = 30
const ASIDE_MS = ASIDE_DAYS * 24 * 60 * 60 * 1000

export const createStore = (
  rows: Backend<AccountRows>,
  keeps: SyncStorage["keeps"],
  onGone?: () => void,
) =>
  createAccountStore(rows, {
    keeps,
    onGone,
    queueEdit,
  })

export const openStore = async (database: string, onGone = () => {}) =>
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
async function withLocal<R>(work: (local: WorkspaceBackend) => Promise<R>) {
  const local = await openLocalDatabase(markOutdated)
  try {
    return await work(local)
  } finally {
    local.close()
  }
}

/** Rejects when the browser cannot read it: that is not "no account". */
export const readKept = () =>
  withLocal((local) => readTransactionOf(local, ["meta"], readGiven))

/** Writes down who the account is of. It goes away with the account. */
export const rememberIdentity = (database: string, identity: SignInIdentity) =>
  withLocal(async (local) => {
    const current = await readTransactionOf(local, ["meta"], readGiven)
    const isCurrent =
      current?.database === database && current.person === identity.person
    if (!isCurrent || isSame(current.identity, identity)) return
    await local.transaction(async (tables) => {
      const given = await readGiven(tables)
      const isTheirs =
        given?.database === database && given.person === identity.person
      if (!isTheirs || isSame(given.identity, identity)) return
      const row = givenRow({ ...given, identity })
      await tables.save(new Map([["meta", new Map([[GIVEN_KEY, row]])]]))
    })
  })

/** What this browser holds without an account, open or closed. */
export const readBefore = () =>
  withLocal((local) =>
    readTransactionOf(local, WORKSPACE_TABLES, async (tables) => {
      const rows = await readRows(tables)
      const isEmpty = [...rows].every(
        ([table, found]) =>
          table === "meta" || table === "timetables" || found.size === 0,
      )
      return { isEmpty, isOpen: (await readGiven(tables)) === null }
    }),
  )

/** Tells the other pages to look again. They also do when they wake. */
export function tellPages() {
  try {
    raiseSignal()
  } catch (error) {
    reportStoreError("tell the pages", error)
  }
}

const readRows = async ({ all }: Pick<ReadTableAccess, "all">) => {
  const rows: TableWrites = new Map()
  for (const table of WORKSPACE_TABLES) {
    const found = await all(table)
    rows.set(table, new Map(found.map((row) => [keyOf(table, row), row])))
  }
  return rows
}

const isSameRows = (a: TableWrites, b: TableWrites) =>
  [...a].every(([table, rows]) => {
    const others = b.get(table)!
    return (
      rows.size === others.size &&
      [...rows].every(([key, row]) => isSame(row, others.get(key)))
    )
  })

/** What an account starts with, from the rows of this browser. */
function rowsToGive(rows: TableWrites): TableWrites {
  const given = new Map(rows)
  // The history of the import is about the old block, which stays here.
  given.delete("meta")
  const subjects = [...rows.get("subjects")!.values()] as SubjectRow[]
  // Without the subjects of a cut title that whole titles took the place of.
  given.set(
    "subjects",
    new Map(
      subjects
        .filter(({ key }) => copiesOf(subjects, key).length === 0)
        .map((row) => [row.key, row]),
    ),
  )
  return given
}

/** Everything of a workspace, once what the old block holds is in it. */
export async function copyToGive(workspace: WorkspaceBackend) {
  const { value } = await writeWorkspace(workspace, readRows)
  return rowsToGive(value)
}

/**
 * Makes the account that this browser keeps, with a copy of what it holds. That
 * stays where it is, closed. Null when another page was faster, to edit or to
 * sign in: look again. Rejects, with nothing changed, when there is no room.
 */
export async function createKept(person: string): Promise<KeptAccount | null> {
  const kept: KeptAccount = {
    database: PREFIX + crypto.randomUUID(),
    person,
    since: new Date().toISOString(),
  }
  const { database } = kept
  // Nobody waits for this lock. It tells the other pages that this database is
  // not one that a closed page left.
  return navigator.locks
    .request(database, () =>
      withLocal(async (local) => {
        const block = readLegacyBlock()
        const { value: seen } = await writeWorkspace(local, readRows)
        let isMade = false
        try {
          await withStore(database, async (store) => {
            raiseSignal()
            await store.begin(rowsToGive(seen))
          })
          isMade = await local.transaction(async (tables) => {
            const isUnchanged =
              readLegacyBlock() === block &&
              isSameRows(seen, await readRows(tables))
            if (!isUnchanged) return false
            const row = new Map([[GIVEN_KEY, givenRow(kept)]])
            await tables.save(new Map([["meta", row]]))
            return true
          })
        } finally {
          if (!isMade) await removeLeft(database).catch(() => undefined)
        }
        if (isMade) tellPages()
        return isMade ? kept : null
      }),
    )
    .catch((error: unknown) => {
      if (error instanceof ClosedCalendarError) return null
      throw error
    })
}

/**
 * Removes a database that is not the one of the account kept here. Resolves to
 * whether it is gone: a page can hold it open, then only its rows are.
 */
async function removeLeft(database: string) {
  if ((await readKept())?.database === database) return false
  await withStore(database, (store) => store.clear())
  return removeDatabase(database)
}

/** An account that ended is still here: the browser refused to take it out. */
export class NotFinishedError extends Error {
  override name = "NotFinishedError"
  constructor(
    readonly person: string,
    readonly inner: unknown,
  ) {
    super()
  }
}

export type FoundAccount = {
  kept: KeptAccount
  isJoined: boolean
  /** Null when the browser cannot open its database. */
  state: AccountState | null
}

/**
 * The account kept here. One that ended is first removed, to the end, or it
 * rejects with `NotFinishedError`. `isNone` says that there is none when the
 * browser opens no database at all.
 */
export async function findKept(
  isNone = () => !hasAccountSignal(),
): Promise<FoundAccount | null> {
  const kept = await readKept().catch((error: unknown) => {
    if (!isNone()) throw error
    return null
  })
  if (!kept) return null
  let state: AccountState
  try {
    state = await withStore(kept.database, (store) => store.readState())
  } catch (error) {
    reportStoreError("read account", error)
    return { kept, isJoined: true, state: null }
  }
  const { status } = state
  if (isThere(status)) return { kept, isJoined: status === "open", state }
  await finish(kept, status === "gone" ? "putBack" : status).catch(
    (error: unknown) => {
      throw new NotFinishedError(kept.person, error)
    },
  )
  return null
}

/**
 * Ends the account in its own database: from there on no page edits it, and it
 * cannot come back. Null, with nothing changed, as for `AccountStore.end`.
 * Rejects with nothing changed too.
 */
export const endKept = (
  { database }: KeptAccount,
  ...asked: Parameters<AccountStore["end"]>
) => withStore(database, (store) => store.end(...asked))

const removalsOf = (rows: TableWrites): TableWrites =>
  new Map(
    [...rows].map(([table, found]) => [
      table,
      new Map([...found.keys()].map((key) => [key, null])),
    ]),
  )

/**
 * Empties the browser's own database while the account is there: `erase` opens
 * it again, and the old block goes first, or a page would import it once more.
 */
const eraseBefore = (kept: KeptAccount, { isOpen }: { isOpen: boolean }) =>
  withLocal((local) =>
    local.transaction(async (tables) => {
      if ((await readGiven(tables))?.database !== kept.database) return
      window.localStorage.removeItem(LEGACY_STORAGE_KEY)
      const writes = removalsOf(await readRows(tables))
      if (!isOpen) writes.get("meta")!.delete(GIVEN_KEY)
      await tables.save(writes)
    }),
  )

const putBack = (kept: KeptAccount) =>
  withLocal((local) =>
    local.transaction(async (tables) => {
      if ((await readGiven(tables))?.database !== kept.database) return
      await tables.save(new Map([["meta", new Map([[GIVEN_KEY, null]])]]))
    }),
  )

/** The copy that the account made of itself, in the place of what was before. */
async function putCopyBack(kept: KeptAccount) {
  const copy = await withStore(kept.database, (store) => store.readRows())
  await withLocal((local) =>
    local.transaction(async (tables) => {
      if ((await readGiven(tables))?.database !== kept.database) return
      window.localStorage.removeItem(LEGACY_STORAGE_KEY)
      const writes = removalsOf(await readRows(tables))
      for (const [table, rows] of rowsToGive(copy))
        writes.set(table, new Map([...writes.get(table)!, ...rows]))
      await tables.save(writes)
    }),
  )
}

export type FoundAccountForOpen = {
  kept: KeptAccount
  isJoined: boolean
  /** Always populated when the database can be opened; avoids scanning record tables. */
  summary: AccountSummary | null
  /** Populated only when another student is signed in and the unsent count is needed. */
  state: AccountState | null
}

/**
 * Like `findKept`, but reads only the `state` table (`readSummary`) when the
 * kept account belongs to `signedInPerson` (or nobody is signed in), avoiding
 * full-table record scans on every signed-in page load.
 */
export async function findKeptForOpen(
  signedInPerson: string | null,
  isNone = () => !hasAccountSignal(),
): Promise<FoundAccountForOpen | null> {
  const kept = await readKept().catch((error: unknown) => {
    if (!isNone()) throw error
    return null
  })
  if (!kept) return null
  const needsFull = signedInPerson !== null && kept.person !== signedInPerson
  let summary: AccountSummary
  let state: AccountState | null = null
  try {
    if (needsFull) {
      state = await withStore(kept.database, (store) => store.readState())
      summary = state
    } else {
      summary = await withStore(kept.database, (store) => store.readSummary())
    }
  } catch (error) {
    reportStoreError("read account", error)
    return { kept, isJoined: true, summary: null, state: null }
  }
  const { status } = summary
  if (isThere(status))
    return { kept, isJoined: status === "open", summary, state }
  await finish(kept, status === "gone" ? "putBack" : status).catch(
    (error: unknown) => {
      throw new NotFinishedError(kept.person, error)
    },
  )
  return null
}

export const isOld = (
  { since }: KeptAccount,
  state: Pick<AccountState, "setAsideAt"> | null,
) => Date.now() - Date.parse(state?.setAsideAt ?? since) >= ASIDE_MS

/**
 * Whether the calendar of before stayed closed for too long to come back. That
 * of an account never joined was never set aside: it always comes back.
 */
async function isForgotten(kept: KeptAccount) {
  const state = await withStore(kept.database, (store) => store.readSummary())
  const wasJoined = state.setAsideAt !== null || state.status === "gone"
  return wasJoined && isOld(kept, state)
}

/**
 * Takes an account that ended out of this browser. Each step can be done again:
 * rejecting means that some of its data can still be here.
 */
export async function finish(kept: KeptAccount, ending: Ending) {
  if (ending === "erase" || (await isForgotten(kept)))
    await eraseBefore(kept, { isOpen: true })
  else await (ending === "copyBack" ? putCopyBack(kept) : putBack(kept))
  await withStore(kept.database, (store) => store.clear())
  tellPages()
}

/** The calendar of before is kept for a while, then erased. It stays closed. */
export async function forgetBefore({
  kept,
  isJoined,
  state,
}: {
  kept: KeptAccount
  isJoined: boolean
  state: Pick<AccountState, "setAsideAt"> | null
}) {
  if (isJoined && isOld(kept, state)) await eraseBefore(kept, { isOpen: false })
}

/** Removes the databases that a closed or sleeping page left behind. */
export async function cleanUp() {
  const names = await Dexie.getDatabaseNames()
  const isGone = await Promise.all(
    names
      .filter((name) => name.startsWith(PREFIX))
      .map((name) =>
        navigator.locks.request(name, { ifAvailable: true }, (lock) =>
          lock ? removeLeft(name) : false,
        ),
      ),
  )
  if (isGone.every(Boolean) && !(await readKept())) dropSignal()
}
