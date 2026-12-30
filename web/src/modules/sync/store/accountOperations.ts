import type {
  Download,
  RecordRef,
  SetAside,
  StoredPart,
  SyncMemory,
  SyncOperation,
} from "@timecalendar/client-core/sync"
import type { TableAccess } from "../../calendar/store/workspaceBackend"
import { openDraft } from "../../calendar/store/workspaceWriter"
import {
  accountKeyOf,
  type AccountRows,
  type AccountStatus,
  type AccountTable,
  type Ending,
  isOfThisBrowser,
  type LocalPart,
  RECORD_TABLES,
  recordKey,
  type RecordRow,
  type StateKey,
  tableOf,
} from "./accountRows"

// What each operation of the engine does to the rows, inside one transaction.
// Everything is written at its end, or nothing is.

export const openAccountDraft = (tables: TableAccess<AccountRows>) =>
  openDraft(tables, accountKeyOf)
export type AccountDraft = ReturnType<typeof openAccountDraft>

type StateValues = {
  revision: number
  memory: SyncMemory
  download: Download
  setAside: SetAside
  status: AccountStatus
  /** Since when the calendar of before is kept out of the account. */
  notAdded: string
  /**
   * Set when the copy set aside is of the account itself, that our server no
   * longer had, and not of the calendar of before.
   */
  ownCopy: "added" | "notAdded"
}

export const stateOf = <K extends StateKey>(draft: AccountDraft, key: K) =>
  (draft.rowOf("state", key)?.value ?? null) as StateValues[K] | null
export const setState = <K extends StateKey>(
  { write }: AccountDraft,
  key: K,
  value: StateValues[K] | null,
) => write("state", key, value === null ? null : { key, value })

/** Tells the engine, and every tab, that what it read is no longer there. */
export const bumpRevision = (draft: AccountDraft) =>
  setState(draft, "revision", (stateOf(draft, "revision") ?? 0) + 1)

/** The rows of the queue, the oldest edit first. */
export const queueOf = (draft: AccountDraft) =>
  draft.rowsOf("queue").toSorted((a, b) => a.order - b.order)

export async function clearTables(
  { load, rowsOf, write }: AccountDraft,
  tables: readonly AccountTable[],
) {
  await Promise.all(tables.map((table) => load(table)))
  for (const table of tables) {
    for (const row of rowsOf(table))
      write(table, accountKeyOf(table, row), null)
  }
}

export async function findRecord(draft: AccountDraft, ref: RecordRef) {
  const table = tableOf(ref.kind)
  await draft.load(table)
  return draft.rowOf(table, recordKey(ref))
}

const TABLES_OF = {
  records: RECORD_TABLES,
  queue: ["queue"],
  memory: [],
  download: ["downloaded"],
  offers: ["offers"],
  setAside: ["aside"],
} as const satisfies Record<StoredPart, readonly AccountTable[]>

/** Only a sign-out or a deletion erases everything. */
export const isWholeErase = (operation: SyncOperation) =>
  operation.do === "erase" &&
  Object.keys(TABLES_OF).every((part) =>
    operation.parts.includes(part as StoredPart),
  )

/** What becomes of the calendar of before when the account ends now. */
export const endingOf = (draft: AccountDraft): Ending =>
  stateOf(draft, "status") === "open" && !stateOf(draft, "notAdded")
    ? "erase"
    : "putBack"

/**
 * What these operations change to the status of the account. Those that sign out
 * or delete it end it in the same transaction, whatever comes after them: an edit
 * saved later would be in no warning. Must run before the operations, which erase
 * what it reads.
 */
export function followStatus(
  draft: AccountDraft,
  operations: readonly SyncOperation[],
) {
  const status = stateOf(draft, "status")
  if (status !== "joining" && status !== "open") return
  if (operations.some((one) => one.do === "putBack"))
    setState(
      draft,
      "status",
      stateOf(draft, "ownCopy") ? "copyBack" : "putBack",
    )
  else if (operations.some(isWholeErase))
    setState(draft, "status", endingOf(draft))
  else if (operations.some((one) => one.do === "remember"))
    setState(draft, "status", "open")
  // A copy is made when the student answers. Erased next, it is not added.
  const copy = operations.find((one) => one.do === "setAside")
  const isErased = (one: SyncOperation) =>
    one.do === "erase" && one.parts.includes("records")
  if (!copy) return
  const isAdded = !operations.slice(operations.indexOf(copy)).some(isErased)
  if (status === "open")
    setState(draft, "ownCopy", isAdded ? "added" : "notAdded")
  else if (!isAdded) setState(draft, "notAdded", copy.savedAt)
}

/** Runs the operations of one list, in order. */
export function openOperations(draft: AccountDraft) {
  const { load, rowsOf, write } = draft
  /**
   * What this browser knew of the items erased by this list: a download that
   * takes the place of the records brings most of them back.
   */
  const known = new Map<string, LocalPart>()
  /** This list puts the account in the place of what this browser held. */
  let isReplaced = false
  /** Lazily initialised monotonically increasing order for new queue rows. */
  let nextOrder: number | undefined
  let queueLoaded = false

  const removeRow = (row: RecordRow) => {
    if (row.local) known.set(row.key, row.local)
    write(tableOf(row.kind), row.key, null)
  }

  const putRow = (row: RecordRow) => {
    const local = { ...known.get(row.key), ...row.local }
    if (row.kind === "calendar") {
      const positions = rowsOf("calendar")
        .filter(({ key }) => key !== row.key)
        .map(({ local: other }) => other?.position ?? 0)
      local.position ??= Math.max(-1, ...positions) + 1
      if (row.calendar) {
        // It is the calendar of before that the server no longer has.
        if (local.token !== row.calendar.token) delete local.missingAt
        local.token = row.calendar.token
      }
    }
    write(tableOf(row.kind), row.key, {
      ...row,
      ...(Object.keys(local).length > 0 && { local }),
    })
  }

  /**
   * With `keepsOwn`, a download is about to replace the records: the items that
   * no account can hold are not in it, and stay.
   */
  const erase = async (
    parts: readonly StoredPart[],
    { keepsOwn = false } = {},
  ) => {
    for (const part of parts) {
      if (part === "records") {
        for (const row of await loadRecords())
          if (!keepsOwn || !isOfThisBrowser(row)) removeRow(row)
      } else {
        if (part === "queue") nextOrder = undefined
        await clearTables(draft, TABLES_OF[part])
      }
      if (part === "memory" || part === "download" || part === "setAside")
        setState(draft, part, null)
    }
  }

  const loadRecords = async () => {
    await Promise.all(RECORD_TABLES.map((table) => load(table)))
    return RECORD_TABLES.flatMap((table) => rowsOf(table))
  }

  const run = async (operation: SyncOperation): Promise<void> => {
    switch (operation.do) {
      case "put": {
        const { kind, record, fields, calendar } = operation
        const present = await findRecord(draft, operation)
        return putRow({
          ...present,
          key: recordKey(operation),
          kind,
          record,
          fields: { ...present?.fields, ...fields },
          ...(calendar !== undefined && { calendar }),
        })
      }
      case "remove": {
        const present = await findRecord(draft, operation)
        if (present) removeRow(present)
        return
      }
      case "moveCalendar": {
        const { from, to } = operation
        const kind = "calendar"
        const old = await findRecord(draft, { kind, record: from })
        if (!old) return
        removeRow(old)
        const key = recordKey({ kind, record: to })
        if (!draft.rowOf(kind, key)) putRow({ ...old, record: to, key })
        return
      }
      case "queue": {
        if (!queueLoaded) {
          await load("queue")
          queueLoaded = true
        }
        const { row } = operation
        const existing = draft.rowOf("queue", row.id)
        if (existing)
          return write("queue", row.id, { ...row, order: existing.order })
        if (nextOrder === undefined) {
          let max = 0
          for (const item of rowsOf("queue"))
            if (item.order > max) max = item.order
          nextOrder = max + 1
        }
        return write("queue", row.id, { ...row, order: nextOrder++ })
      }
      case "unqueue":
        return operation.ids.forEach((id) => write("queue", id, null))
      case "remember":
        return setState(draft, "memory", operation.memory)
      case "hold":
        setState(draft, "download", operation.download)
        for (const record of operation.records) {
          const key = recordKey(record)
          write("downloaded", key, { key, record })
        }
        return
      case "offer": {
        const key = recordKey(operation.offer)
        return write("offers", key, { key, offer: operation.offer })
      }
      case "dropOffer":
        return write("offers", recordKey(operation.offer), null)
      case "setAside": {
        isReplaced = true
        await clearTables(draft, ["aside"])
        for (const row of await loadRecords()) write("aside", row.key, row)
        return setState(draft, "setAside", { savedAt: operation.savedAt })
      }
      case "putBack": {
        const copy = stateOf(draft, "setAside")
        if (!copy) throw new Error("There is no copy to put back")
        await load("aside")
        const aside = rowsOf("aside")
        await erase(Object.keys(TABLES_OF) as StoredPart[])
        // A page can put it back late: how old it is decides then (`finish`).
        const since = stateOf(draft, "ownCopy")
          ? null
          : stateOf(draft, "notAdded")
        setState(draft, "notAdded", since ?? copy.savedAt)
        return aside.forEach(putRow)
      }
      case "erase":
        return erase(operation.parts, {
          keepsOwn: !isReplaced && !isWholeErase(operation),
        })
      default:
        // One of a newer engine: writing the rest would be half of a decision.
        throw new Error(
          `Unknown operation ${(operation satisfies never as { do: string }).do}`,
        )
    }
  }

  return { run, putRow, removeRow }
}

/**
 * Drops the timetables of the calendars that these operations took away. When
 * they put another calendar in the same place, it shows the last classes of the
 * one before until its own first refresh.
 */
export async function moveTimetables(
  draft: AccountDraft,
  before: readonly RecordRow[],
  operations: readonly SyncOperation[],
) {
  const kind = "calendar"
  const tokens = new Set(draft.rowsOf(kind).map(({ local }) => local?.token))
  for (const { record: old, local } of before) {
    if (!local?.token || tokens.has(local.token)) continue
    const record = operations.reduce(
      (id, one) => (one.do === "moveCalendar" && one.from === id ? one.to : id),
      old,
    )
    const token = draft.rowOf(kind, recordKey({ kind, record }))?.local?.token
    await draft.load("timetables")
    const last = draft.rowOf("timetables", local.token)
    if (token && last && !draft.rowOf("timetables", token))
      draft.write("timetables", token, { ...last, token, ofReplaced: true })
    draft.write("timetables", local.token, null)
  }
}
