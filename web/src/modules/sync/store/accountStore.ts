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
  forgetTimetables,
  openAccountDraft,
  openOperations,
  queueOf,
  stateOf,
} from "./accountOperations"
import {
  ACCOUNT_TABLES,
  type AccountRows,
  RECORD_TABLES,
  isOfThisBrowser,
  recordKey,
  tableOf,
  toRecord,
} from "./accountRows"
import {
  isSupport,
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
  /** Whether the account is still in these rows. */
  isThere: () => Promise<boolean>
  /** What to give back to this browser; null once the account was joined. */
  readUnjoined: () => Promise<TableWrites | null>
  /** Empties every table. Nothing can be written after it, from any tab. */
  clear: () => Promise<void>
}

export type AccountStoreOptions = {
  keeps: SyncStorage["keeps"]
  queueEdit: QueueEdit
  now?: () => string
  newId?: () => string
  /** Another tab signed out, and this one did not hear of it. */
  onGone?: () => void
}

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

/** Runs `work` while the account is there; `ifGone` takes its place otherwise. */
type Transaction = <R>(
  work: (draft: AccountDraft, save: () => Promise<void>) => Promise<R>,
  ifGone: () => R,
) => Promise<R>

function openStorage(
  transaction: Transaction,
  keeps: SyncStorage["keeps"],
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
        forgetTimetables(draft, before)
        if (!withTimetables) await clearTables(draft, ["timetables"])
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
            records: found.filter((row) => !isOfThisBrowser(row)).map(toRecord),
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
          // The server can send the timetables again, and nothing else.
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
  const transaction: Transaction = async (work, ifGone) => {
    const result = await rows.transaction(async (tables) => {
      const draft = openAccountDraft(tables)
      await draft.load("state")
      if (stateOf(draft, "revision") === null) return null
      return { value: await work(draft, () => tables.save(draft.writes)) }
    })
    if (result) return result.value
    onGone()
    return ifGone()
  }

  return {
    storage: openStorage(transaction, keeps),
    workspace: {
      transaction: (work) =>
        transaction(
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
      close: rows.close,
    },
    begin: async (writes) => {
      const begin = (given: TableWrites) =>
        rows.transaction(async (tables) => {
          const draft = openAccountDraft(tables)
          await saveWorkspace(draft, context, given)
          bumpRevision(draft)
          await tables.save(draft.writes)
        })
      await begin(writes).catch((error: unknown) => {
        if (failureOf(error) !== "full") throw error
        // The server can send the timetables again, and nothing else.
        return begin(
          new Map([...writes].filter(([table]) => !isSupport(table))),
        )
      })
    },
    isThere: () =>
      rows.transaction(async (tables) => {
        const draft = openAccountDraft(tables)
        await draft.load("state")
        return stateOf(draft, "revision") !== null
      }),
    readUnjoined: () =>
      transaction(
        async (draft) => {
          if (stateOf(draft, "memory")) return null
          const writes: TableWrites = new Map()
          for (const table of WORKSPACE_TABLES)
            if (!isSupport(table)) {
              const found = await readWorkspace(draft, table)
              writes.set(
                table,
                new Map(found.map((row) => [keyOf(table, row), row])),
              )
            }
          return writes
        },
        () => null,
      ),
    clear: () =>
      rows.transaction(async (tables) => {
        const draft = openAccountDraft(tables)
        await clearTables(draft, ACCOUNT_TABLES)
        await tables.save(draft.writes)
      }),
  }
}
