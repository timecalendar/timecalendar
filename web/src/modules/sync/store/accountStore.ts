import type {
  QueueEdit,
  Snapshot,
  SyncStorage,
} from "@timecalendar/client-core/sync"
import { failureOf } from "../../calendar/store/storeErrors"
import type {
  Backend,
  TableWrites,
} from "../../calendar/store/workspaceBackend"
import {
  keyOf,
  WORKSPACE_TABLES,
  type WorkspaceRows,
} from "../../calendar/store/workspaceRows"
import {
  type AccountDraft,
  bumpRevision,
  clearTables,
  endingOf,
  moveTimetables,
  openAccountDraft,
  openOperations,
  queueOf,
  setState,
  stateOf,
} from "./accountOperations"
import {
  ACCOUNT_TABLES,
  type AccountRows,
  type Ending,
  RECORD_TABLES,
  isOfThisBrowser,
  recordKey,
  tableOf,
  toRecord,
} from "./accountRows"
import {
  dropTimetables,
  type EditContext,
  noteUnsendable,
  readWorkspace,
  rowsForScreens,
  saveWorkspace,
  sourceOf,
} from "./accountWorkspace"

// The data of an account in this browser, in its database or in memory: the
// same code and the same queue for both. The engine sees a `SyncStorage`, the
// screens see the workspace that they always read, and both write the same rows.

/** The account left this browser: its rows are gone and cannot come back. */
export class AccountGoneError extends Error {
  override name = "AccountGoneError"
}

export type AccountStore = {
  storage: SyncStorage
  workspace: Backend<WorkspaceRows>
  /** Fills an empty store. The account is there once this is saved. */
  begin: (writes: TableWrites) => Promise<void>
  /** Whether these rows can be shown, or how the account ended here. */
  readStatus: () => Promise<AccountStatus>
  /**
   * Ends the account here: from this transaction on, no tab edits it. `rows` is
   * what to give back to this browser, null when it has nothing newer. To hold
   * an account that was never joined is to put back what it was given, and
   * `signOut` erases it once it was joined and puts it back otherwise.
   */
  end: (
    how: Ending | "signOut",
  ) => Promise<{ status: AccountStatus; rows: Rows | null }>
  /** The owner of an account on hold is back. */
  resume: () => Promise<void>
  /** Erases the copy set aside once it is too old, with `before` in any case. */
  forgetAside: (options: { before: boolean }) => Promise<void>
  /** Empties every table. Nothing can be written after it, from any tab. */
  clear: () => Promise<void>
  /** This page is done with it: what it still has under way finds nothing. */
  close: () => void
}
/** `gone` when its rows were erased, or never came. */
export type AccountStatus = "open" | "gone" | Ending
type Rows = TableWrites

export type AccountStoreOptions = {
  keeps: SyncStorage["keeps"]
  queueEdit: QueueEdit
  now?: () => string
  newId?: () => string
  /** Another tab signed out, and this one did not hear of it. */
  onGone?: () => void
}

const ASIDE_DAYS = 30
export const isAsideTooOld = (since: string, now: string) =>
  !(Date.parse(now) - Date.parse(since) < ASIDE_DAYS * 24 * 60 * 60 * 1000)

/** What `read` says once the account is gone: no write can be based on it. */
const GONE: Snapshot = {
  revision: "gone",
  memory: null,
  queue: [],
  records: [],
  download: null,
  offers: [],
  setAside: null,
}

type Draft = [draft: AccountDraft, save: () => Promise<void>]
/** Runs `work` while the account is there; `ifGone` takes its place otherwise. */
type Transaction = <R>(
  work: (...draft: Draft) => Promise<R>,
  ifGone: () => R,
) => Promise<R>

const statusOf = (draft: AccountDraft): AccountStatus =>
  stateOf(draft, "revision") === null
    ? "gone"
    : (stateOf(draft, "closed") ?? "open")

function openStorage(
  transaction: Transaction,
  keeps: SyncStorage["keeps"],
  context: EditContext,
): SyncStorage {
  const apply = (
    operations: Parameters<SyncStorage["apply"]>[0],
    revision: Snapshot["revision"],
    { withTimetables }: { withTimetables: boolean },
  ) =>
    transaction<"applied" | "stale">(
      async (draft, save) => {
        if (stateOf(draft, "revision") !== revision) return "stale"
        await draft.load("calendar")
        const before = draft.rowsOf("calendar")
        const { run } = openOperations(draft)
        for (const operation of operations) await run(operation)
        await moveTimetables(draft, before, operations)
        if (!withTimetables) await dropTimetables(draft)
        await noteUnsendable(draft, context)
        const ending = stateOf(draft, "memory") ? null : endingOf(operations)
        if (ending) setState(draft, "closed", ending)
        bumpRevision(draft)
        await save()
        return "applied"
      },
      () => "stale",
    )

  return {
    keeps,
    read: (records) =>
      transaction<Snapshot>(
        async (draft) => {
          const tables =
            records === "all"
              ? RECORD_TABLES
              : new Set(records.map(({ kind }) => tableOf(kind)))
          for (const table of [...tables, "queue", "offers"] as const)
            await draft.load(table)
          const found =
            records === "all"
              ? RECORD_TABLES.flatMap((table) => draft.rowsOf(table))
              : records.flatMap(
                  (ref) => draft.rowOf(tableOf(ref.kind), recordKey(ref)) ?? [],
                )
          return {
            revision: stateOf(draft, "revision")!,
            memory: stateOf(draft, "memory"),
            queue: queueOf(draft).map(({ order: _, ...row }) => row),
            // The account has no such item: only its own row asks for one.
            records: found
              .filter((row) => records !== "all" || !isOfThisBrowser(row))
              .map(toRecord),
            download: stateOf(draft, "download"),
            offers: draft.rowsOf("offers").map(({ offer }) => offer),
            setAside: stateOf(draft, "setAside"),
          }
        },
        () => GONE,
      ),
    readDownload: () =>
      transaction(
        async (draft) => {
          await draft.load("downloaded")
          return draft.rowsOf("downloaded").map(({ record }) => record)
        },
        () => [],
      ),
    apply: (operations, revision) =>
      apply(operations, revision, { withTimetables: true }).catch(
        (error: unknown) => {
          if (failureOf(error) !== "full") throw error
          return apply(operations, revision, { withTimetables: false })
        },
      ),
  }
}

export function createAccountStore(
  rows: Backend<AccountRows>,
  {
    keeps,
    queueEdit,
    now = () => new Date().toISOString(),
    newId = () => crypto.randomUUID(),
    onGone = () => {},
  }: AccountStoreOptions,
): AccountStore {
  const context = { queueEdit, now, newId }
  let isClosed = false
  const withState = <R>(work: (...draft: Draft) => Promise<R>) =>
    rows.transaction(async (tables) => {
      const draft = openAccountDraft(tables)
      await draft.load("state")
      return work(draft, () => tables.save(draft.writes))
    })
  /** The engine still reads what it ended itself, never what another one did. */
  const whileThere =
    (isThere: (status: AccountStatus) => boolean): Transaction =>
    async (work, ifGone) => {
      if (isClosed) return ifGone()
      const result = await withState(async (draft, save) =>
        isThere(statusOf(draft)) ? { value: await work(draft, save) } : null,
      ).catch((error: unknown) => {
        // Closed in the middle: nothing of it was saved.
        if (isClosed) return null
        throw error
      })
      // A database that closes still saves what is under way. In memory, it went
      // with the page.
      if (result && (keeps === "device" || !isClosed)) return result.value
      onGone()
      return ifGone()
    }
  const forEngine = whileThere(
    (status) => status !== "gone" && status !== "hold",
  )
  const forScreens = whileThere((status) => status === "open")
  const close = () => {
    isClosed = true
    rows.close()
  }

  return {
    storage: openStorage(forEngine, keeps, context),
    workspace: {
      transaction: (work) =>
        forScreens(
          (draft, save) =>
            work({
              all: (table) => readWorkspace(draft, table),
              save: async (writes, history) => {
                await saveWorkspace(draft, context, writes, history)
                await save()
              },
            }),
          () => {
            throw new AccountGoneError()
          },
        ),
      watch: (table, onRows, onError) =>
        rows.watch(
          sourceOf(table),
          (found) => onRows(rowsForScreens(table, found)),
          onError,
        ),
      close,
    },
    begin: async (writes) => {
      const begin = (given: TableWrites, { isFull }: { isFull: boolean }) =>
        rows.transaction(async (tables) => {
          const draft = openAccountDraft(tables)
          await saveWorkspace(draft, context, given)
          if (isFull) await dropTimetables(draft)
          bumpRevision(draft)
          await tables.save(draft.writes)
        })
      await begin(writes, { isFull: false }).catch((error: unknown) => {
        if (failureOf(error) !== "full") throw error
        // The history of the import stays with what this browser had before.
        const others = new Map(
          [...writes].filter(([table]) => table !== "meta"),
        )
        return begin(others, { isFull: true })
      })
    },
    readStatus: () => withState((draft) => Promise.resolve(statusOf(draft))),
    end: (how) =>
      withState(async (draft, save) => {
        const before = statusOf(draft)
        if (before === "gone") return { status: before, rows: null }
        const isJoined = stateOf(draft, "memory") !== null
        const isEnding = before === "erase" || before === "putBack"
        let status = how === "signOut" ? "erase" : how
        if (how === "hold" || how === "signOut") {
          if (isEnding) status = before
          else if (!isJoined) status = "putBack"
        }
        setState(draft, "closed", status)
        await save()
        if (status !== "putBack" || isJoined) return { status, rows: null }
        const unjoined: TableWrites = new Map()
        for (const table of WORKSPACE_TABLES) {
          const found = await readWorkspace(draft, table)
          unjoined.set(
            table,
            new Map(found.map((row) => [keyOf(table, row), row])),
          )
        }
        return { status, rows: unjoined }
      }),
    resume: () =>
      withState((draft, save) => {
        if (statusOf(draft) === "hold") setState(draft, "closed", null)
        return save()
      }),
    forgetAside: ({ before }) =>
      withState(async (draft, save) => {
        const copy = stateOf(draft, "setAside")
        if (copy && isAsideTooOld(copy.savedAt, now())) {
          await clearTables(draft, ["aside"])
          setState(draft, "setAside", null)
          bumpRevision(draft)
        }
        // The history of the old block quotes what it held.
        if (before) await clearTables(draft, ["meta"])
        return save()
      }),
    clear: () =>
      withState(async (draft, save) => {
        await clearTables(draft, ACCOUNT_TABLES)
        await save()
      }),
    close,
  }
}
