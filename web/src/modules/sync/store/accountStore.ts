import {
  getNotInAccount,
  type QueueEdit,
  type Snapshot,
  type SyncOperation,
  type SyncStorage,
} from "@timecalendar/client-core/sync"
import {
  ClosedCalendarError,
  failureOf,
  reportStoreError,
} from "../../calendar/store/storeErrors"
import type {
  Backend,
  TableWrites,
} from "../../calendar/store/workspaceBackend"
import type { WorkspaceRows } from "../../calendar/store/workspaceRows"
import {
  type AccountDraft,
  bumpRevision,
  clearTables,
  endingOf,
  followStatus,
  isWholeErase,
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
  type AccountStatus,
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

/** An edit made before the student said what to do with the calendar shown. */
class NotJoinedError extends Error {
  override name = "NotJoinedError"
}

export type AccountState = {
  /** `gone` when its rows were erased, or never came. */
  status: AccountStatus | "gone"
  revision: Snapshot["revision"]
  /**
   * How many items are not in the account, with the texts that are still offered:
   * an item in two lists counts once, as in `SignOutList`.
   */
  unsent: number
  /** Since when the calendar of before is out of the account, or copied in it. */
  setAsideAt: string | null
}

/** How an account ended here. */
export type Ended = {
  ending: Ending
  /** As in `AccountState`, in the transaction that ended it. */
  unsent: number
}

export type AccountStore = {
  storage: SyncStorage
  workspace: Backend<WorkspaceRows>
  /** Fills an empty store. It is joined once the engine remembers the account. */
  begin: (writes: TableWrites) => Promise<void>
  readState: () => Promise<AccountState>
  /**
   * Calls back when what the engine reads changed, from any page. `isEdited`
   * says that the queue did. Returns how to stop.
   */
  watch: (onChange: (isEdited: boolean) => void) => () => void
  /**
   * Ends the account here: from this transaction on, no page edits it. Resolves
   * to how it did, or to null, with nothing changed, when an edit came after
   * `revision` or when `isRight` says no by then. An account that ended stays as
   * it did.
   */
  end: (
    revision?: Snapshot["revision"],
    isRight?: () => boolean,
  ) => Promise<Ended | null>
  /** Empties every table. Nothing can be written after it, from any page. */
  clear: () => Promise<void>
  /** This page is done with it: what it still has under way finds nothing. */
  close: () => void
}

export type AccountStoreOptions = {
  keeps: SyncStorage["keeps"]
  queueEdit: QueueEdit
  now?: () => string
  newId?: () => string
  /** The account is over, whoever ended it. */
  onGone?: () => void
}

/** What `read` says once the account is over: no write can be based on it. */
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
/**
 * Runs `work` while the account is there; `ifGone` takes its place otherwise.
 * With `readsEnded` it also runs on an account that ended and is not gone yet.
 */
type Transaction = <R>(
  work: (...draft: Draft) => Promise<R>,
  ifGone: () => R,
  options?: { readsEnded: boolean },
) => Promise<R>

const statusOf = (draft: AccountDraft) => stateOf(draft, "status") ?? "gone"
/** Whether the account is still there, to read and to edit. */
export const isThere = (
  status: AccountState["status"],
): status is "open" | "joining" => status === "open" || status === "joining"

/** How many items are not in the account, each one once. */
async function countUnsent(draft: AccountDraft) {
  await draft.load("queue")
  await draft.load("offers")
  const { waiting, refused } = getNotInAccount(queueOf(draft))
  const offered = draft.rowsOf("offers").map(({ offer }) => offer)
  return new Set([...waiting, ...refused, ...offered].map(recordKey)).size
}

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
        followStatus(draft, operations)
        const { run } = openOperations(draft)
        for (const operation of operations) await run(operation)
        await moveTimetables(draft, before, operations)
        if (!withTimetables) await dropTimetables(draft)
        await noteUnsendable(draft, context)
        bumpRevision(draft)
        await save()
        return "applied"
      },
      () => {
        // The engine reads again, and finds that the account is over. What it
        // still insists on is refused, but for the end that is already there.
        if (revision !== GONE.revision) return "stale"
        const isEnd = ({ do: name }: SyncOperation) => name === "erase"
        if (operations.some(isWholeErase) || operations.every(isEnd))
          return "applied"
        throw new ClosedCalendarError()
      },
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
          const isOver = !isThere(statusOf(draft))
          return {
            revision: isOver ? GONE.revision : stateOf(draft, "revision")!,
            memory: stateOf(draft, "memory"),
            // Nothing is sent for an account that ended here.
            queue: isOver
              ? []
              : queueOf(draft).map(({ order: _, ...row }) => row),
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
        { readsEnded: true },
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
  const whileThere: Transaction = async (
    work,
    ifGone,
    { readsEnded } = { readsEnded: false },
  ) => {
    if (isClosed) return ifGone()
    const result = await withState(async (draft, save) => {
      const status = statusOf(draft)
      const isOver = !isThere(status)
      if (status === "gone" || (isOver && !readsEnded)) return null
      return { value: await work(draft, save), isOver }
    }).catch((error: unknown) => {
      // Closed in the middle: nothing of it was saved.
      if (isClosed) return null
      throw error
    })
    // A database that closes still saves what is under way. In memory, it went
    // with the page.
    const isLost = !result || (keeps !== "device" && isClosed)
    if (isLost || result.isOver) onGone()
    return isLost ? ifGone() : result.value
  }
  const close = () => {
    isClosed = true
    rows.close()
  }

  return {
    storage: openStorage(whileThere, keeps, context),
    workspace: {
      transaction: (work) =>
        whileThere(
          (draft, save) =>
            work({
              all: (table) => readWorkspace(draft, table),
              save: async (writes, history) => {
                if (statusOf(draft) === "joining") throw new NotJoinedError()
                await saveWorkspace(draft, context, writes, history)
                await save()
              },
            }),
          () => {
            throw new ClosedCalendarError()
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
      const begin = ({ isFull }: { isFull: boolean }) =>
        rows.transaction(async (tables) => {
          const draft = openAccountDraft(tables)
          await saveWorkspace(draft, context, writes)
          if (isFull) await dropTimetables(draft)
          setState(draft, "status", "joining")
          bumpRevision(draft)
          await tables.save(draft.writes)
        })
      await begin({ isFull: false }).catch((error: unknown) => {
        if (failureOf(error) !== "full") throw error
        return begin({ isFull: true })
      })
    },
    readState: () =>
      withState(async (draft) => ({
        status: statusOf(draft),
        revision: stateOf(draft, "revision") ?? GONE.revision,
        unsent: await countUnsent(draft),
        setAsideAt:
          stateOf(draft, "notAdded") ??
          stateOf(draft, "setAside")?.savedAt ??
          null,
      })),
    watch: (onChange) => {
      let queue: string | null = null
      const fail = (error: Error) => reportStoreError("follow account", error)
      const stops = [
        rows.watch(
          "queue",
          (found) => {
            const now = JSON.stringify(found)
            const isEdited = queue !== null && queue !== now
            queue = now
            onChange(isEdited)
          },
          fail,
        ),
        rows.watch("state", () => onChange(false), fail),
        rows.watch("offers", () => onChange(false), fail),
      ]
      return () => stops.forEach((stop) => stop())
    },
    end: (revision, isRight = () => true) =>
      withState(async (draft, save) => {
        const status = statusOf(draft)
        const unsent = await countUnsent(draft)
        if (status === "gone") return { ending: "putBack", unsent }
        if (!isThere(status)) return { ending: status, unsent }
        const isChanged =
          revision !== undefined && revision !== stateOf(draft, "revision")
        if (isChanged || !isRight()) return null
        const ending = endingOf(draft)
        setState(draft, "status", ending)
        bumpRevision(draft)
        await save()
        return { ending, unsent }
      }),
    clear: () =>
      withState(async (draft, save) => {
        await clearTables(draft, ACCOUNT_TABLES)
        await save()
      }),
    close,
  }
}
