import {
  type QueueEdit,
  type RecordRef,
  type Snapshot,
  type SyncOperation,
  type SyncStorage,
} from "@timecalendar/client-core/sync"
import { getUnsent } from "@timecalendar/client-core/sync/engine"
import {
  ClosedCalendarError,
  NotJoinedError,
  failureOf,
  reportStoreError,
} from "../../calendar/store/storeErrors"
import {
  readTransactionOf,
  type Backend,
  type ReadTableAccess,
  type TableWrites,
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
  type AccountTable,
  type Ending,
  RECORD_TABLES,
  type RecordRow,
  isOfThisBrowser,
  recordKey,
  tableOf,
  toOffer,
  toRecord,
} from "./accountRows"
import {
  dropTimetables,
  type EditContext,
  noteUnsendable,
  readAssumed,
  readWorkspace,
  rowsForScreens,
  saveWorkspace,
  sourceOf,
} from "./accountWorkspace"

// The data of an account in this browser, in its database or in memory: the
// same code and the same queue for both. The engine sees a `SyncStorage`, the
// screens see the workspace that they always read, and both write the same rows.

export type AccountState = {
  /** `gone` when its rows were erased, or never came. */
  status: AccountStatus | "gone"
  revision: Snapshot["revision"]
  /**
   * How many items are not in the account, with the texts that are still offered:
   * an item in two lists counts once, as in `SignOutList`. Those of `aside` too.
   */
  unsent: number
  /**
   * Which edits these are, as text: another one when an item of them is edited
   * again, and the same after a send that failed.
   */
  losing: string
  /** The copy set aside is of the account itself, not of the calendar of before. */
  hasOwnCopy: boolean
  /** The calendar of before stays out of the account: it returns when this ends. */
  isNotAdded: boolean
  /**
   * How many items only this copy has: those of `unsent` that no other list has.
   * None in a page that keeps nothing: they were gone with the answer.
   */
  aside: number
  /** Since when the calendar of before is out of the account, or copied in it. */
  setAsideAt: string | null
}

/** Lightweight account metadata read from the `state` table alone. */
export type AccountSummary = Pick<
  AccountState,
  "status" | "revision" | "hasOwnCopy" | "isNotAdded" | "setAsideAt"
>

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
  /** Reads only the `status` key from the `state` table in a read-only transaction. */
  readStatus: () => Promise<AccountState["status"]>
  /** Reads status, revision and set-aside metadata from the `state` table alone. */
  readSummary: () => Promise<AccountSummary>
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
  /** Every row for the screens, also of an account that ended. */
  readRows: () => Promise<TableWrites>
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

type ReadTransaction = <R>(
  tables: readonly AccountTable[],
  work: (
    access: ReadTableAccess<AccountRows>,
    draft: AccountDraft,
  ) => Promise<R>,
  ifGone: () => R,
  options?: { readsEnded: boolean },
) => Promise<R>

const statusOf = (draft: AccountDraft) => stateOf(draft, "status") ?? "gone"
/** Whether the account is still there, to read and to edit. */
export const isThere = (
  status: AccountState["status"],
): status is "open" | "joining" => status === "open" || status === "joining"

/**
 * The items of a copy that is of no calendar of before, nor in the account. A
 * page in memory has no such copy: it said so before the student answered.
 */
async function readAside(draft: AccountDraft, keeps: SyncStorage["keeps"]) {
  if (keeps !== "device" || stateOf(draft, "ownCopy") !== "notAdded") return []
  await draft.load("aside")
  return draft.rowsOf("aside").filter((row) => !isOfThisBrowser(row))
}

/**
 * The items that the account does not have, as the sign-out of the engine. An
 * edit that the account accepted counts while it is in the queue: the pages that
 * follow can say that another device won, and only this one has the text.
 */
async function readMissing(draft: AccountDraft): Promise<RecordRef[]> {
  await Promise.all(
    ([...RECORD_TABLES, "queue"] as const).map((table) => draft.load(table)),
  )
  const { waiting, refused } = getUnsent({
    memory: stateOf(draft, "memory"),
    queue: queueOf(draft),
    records: RECORD_TABLES.flatMap((table) => draft.rowsOf(table))
      .filter((row) => !isOfThisBrowser(row))
      .map(toRecord),
    download: stateOf(draft, "download"),
    setAside: stateOf(draft, "setAside"),
  })
  return [...waiting, ...refused]
}

/** What is not in the account. Each item counts once. */
async function readUnsent(draft: AccountDraft, keeps: SyncStorage["keeps"]) {
  await Promise.all([
    draft.load("offers"),
    ...RECORD_TABLES.map((table) => draft.load(table)),
    draft.load("queue"),
    ...(keeps === "device" && stateOf(draft, "ownCopy") === "notAdded"
      ? [draft.load("aside")]
      : []),
  ])
  // The item of a text that was brought back is what waits, and it counts.
  const offered = draft
    .rowsOf("offers")
    .map(toOffer)
    .filter(({ restored }) => !restored)
  const missing = await readMissing(draft)
  const aside = await readAside(draft, keeps)
  // Each edit makes a row with an id of its own, but not the one of a mark that no
  // account can take: its value says whether it changed.
  const marks = draft.rowsOf("classMark").filter(isOfThisBrowser)
  const edits = queueOf(draft).map(({ id }) => id)
  const known = new Set([...missing, ...offered].map(recordKey))
  // As one sum of a sign-out, where the engine counts the others.
  const onlyAside = aside.filter((row) => !known.has(recordKey(row))).length
  return {
    unsent: known.size + onlyAside,
    aside: onlyAside,
    losing: JSON.stringify([edits, marks, missing, offered, aside]),
  }
}

function openStorage(
  transaction: Transaction,
  readTransaction: ReadTransaction,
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
        const ops = openOperations(draft)
        for (const operation of operations) await ops.run(operation)
        await moveTimetables(draft, before, operations)
        if (!withTimetables) await dropTimetables(draft)
        await noteUnsendable(draft, context, ops)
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
    read: (records) => {
      const recordTables =
        records === "all"
          ? RECORD_TABLES
          : [...new Set(records.map(({ kind }) => tableOf(kind)))]
      return readTransaction<Snapshot>(
        ["state", "queue", "offers", ...recordTables],
        async (access, draft) => {
          const [queueRows, offerRows, found] = await Promise.all([
            access.all("queue"),
            access.all("offers"),
            records === "all"
              ? Promise.all(
                  RECORD_TABLES.map((table) => access.all(table)),
                ).then((lists) => lists.flat())
              : records.length === 0
                ? Promise.resolve<RecordRow[]>([])
                : access.get
                  ? Promise.all(
                      records.map((ref) =>
                        access.get!(tableOf(ref.kind), recordKey(ref)),
                      ),
                    ).then((foundRows) =>
                      foundRows.filter(
                        (row): row is RecordRow => row !== undefined,
                      ),
                    )
                  : Promise.all(
                      recordTables.map((table) => draft.load(table)),
                    ).then(() =>
                      records.flatMap(
                        (ref) =>
                          draft.rowOf(tableOf(ref.kind), recordKey(ref)) ?? [],
                      ),
                    ),
          ])
          const isOver = !isThere(statusOf(draft))
          return {
            revision: isOver ? GONE.revision : stateOf(draft, "revision")!,
            memory: stateOf(draft, "memory"),
            // Nothing is sent for an account that ended here.
            queue: isOver
              ? []
              : queueRows
                  .toSorted((a, b) => a.order - b.order)
                  .map(({ order: _, ...row }) => row),
            // The account has no such item: only its own row asks for one.
            records: found
              .filter((row) => records !== "all" || !isOfThisBrowser(row))
              .map(toRecord),
            download: stateOf(draft, "download"),
            offers: offerRows.map(toOffer),
            setAside: stateOf(draft, "setAside"),
          }
        },
        () => GONE,
        { readsEnded: true },
      )
    },
    readDownload: () =>
      readTransaction(
        ["state", "downloaded"],
        async (access) =>
          (await access.all("downloaded")).map(({ record }) => record),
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
  const noWrite = () => Promise.resolve()
  const withReadState = <R>(
    tables: readonly AccountTable[],
    work: (
      access: ReadTableAccess<AccountRows>,
      draft: AccountDraft,
    ) => Promise<R>,
  ) =>
    readTransactionOf(rows, tables, async (access) => {
      const draft = openAccountDraft({ ...access, save: noWrite })
      await draft.load("state")
      return work(access, draft)
    })
  const readWhileThere: ReadTransaction = async (
    tables,
    work,
    ifGone,
    { readsEnded } = { readsEnded: false },
  ) => {
    if (isClosed) return ifGone()
    const result = await withReadState(tables, async (access, draft) => {
      const status = statusOf(draft)
      const isOver = !isThere(status)
      if (status === "gone" || (isOver && !readsEnded)) return null
      return { value: await work(access, draft), isOver }
    }).catch((error: unknown) => {
      // Closed in the middle: nothing of it was saved.
      if (isClosed) return null
      throw error
    })
    const isLost = !result || (keeps !== "device" && isClosed)
    if (isLost || result.isOver) onGone()
    return isLost ? ifGone() : result.value
  }
  const summaryOf = (draft: AccountDraft): AccountSummary => ({
    status: statusOf(draft),
    revision: stateOf(draft, "revision") ?? GONE.revision,
    hasOwnCopy: stateOf(draft, "ownCopy") !== null,
    isNotAdded: stateOf(draft, "notAdded") !== null,
    setAsideAt:
      stateOf(draft, "notAdded") ?? stateOf(draft, "setAside")?.savedAt ?? null,
  })
  const close = () => {
    isClosed = true
    rows.close()
  }

  return {
    storage: openStorage(whileThere, readWhileThere, keeps, context),
    workspace: {
      transaction: (work) =>
        whileThere(
          (draft, save) =>
            work({
              all: (table) => readWorkspace(draft, table),
              assumed: readAssumed(draft),
              save: async (writes, edits) => {
                if (statusOf(draft) === "joining") throw new NotJoinedError()
                await saveWorkspace(draft, context, writes, edits)
                await save()
              },
            }),
          () => {
            throw new ClosedCalendarError()
          },
        ),
      watch: (table, onRows, onError, onRead, options) =>
        rows.watch(
          sourceOf(table),
          (found) => onRows(rowsForScreens(table, found)),
          onError,
          onRead,
          options,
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
      withReadState(
        [
          "state",
          "offers",
          "queue",
          ...RECORD_TABLES,
          ...(keeps === "device" ? (["aside"] as const) : []),
        ],
        async (_access, draft) => ({
          ...summaryOf(draft),
          ...(await readUnsent(draft, keeps)),
        }),
      ),
    readStatus: () =>
      readTransactionOf(rows, ["state"], async (access) => {
        const row = access.get
          ? await access.get("state", "status")
          : (await access.all("state")).find(({ key }) => key === "status")
        return (row?.value ?? "gone") as AccountState["status"]
      }),
    readSummary: () =>
      withReadState(["state"], (_access, draft) =>
        Promise.resolve(summaryOf(draft)),
      ),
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
        const { unsent } = await readUnsent(draft, keeps)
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
    readRows: () =>
      withReadState(
        ["state", ...WORKSPACE_TABLES.map(sourceOf)],
        async (_access, draft) => {
          await Promise.all(
            WORKSPACE_TABLES.map((table) => draft.load(sourceOf(table))),
          )
          const rows: TableWrites = new Map()
          for (const table of WORKSPACE_TABLES) {
            const found = await readWorkspace(draft, table)
            rows.set(
              table,
              new Map(found.map((row) => [keyOf(table, row), row])),
            )
          }
          return rows
        },
      ),
    clear: () =>
      withState(async (draft, save) => {
        await clearTables(draft, ACCOUNT_TABLES)
        await save()
      }),
    close,
  }
}
