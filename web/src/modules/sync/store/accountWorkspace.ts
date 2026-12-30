import {
  type Edit,
  type Fields,
  KINDS,
  type LocalRecord,
  type OfferedText,
  type QueueEdit,
  type QueueRow,
  type RecordRef,
} from "@timecalendar/client-core/sync"
import { canComeAgain } from "../../calendar/store/missingAt"
import type {
  TableWrites,
  WrittenEdit,
} from "../../calendar/store/workspaceBackend"
import type {
  ItemTable,
  SupportTable,
  WorkspaceRows,
  WorkspaceTable,
} from "../../calendar/store/workspaceRows"
import {
  type AccountDraft,
  bumpRevision,
  findRecord,
  openOperations,
  stateOf,
} from "./accountOperations"
import {
  isOfThisBrowser,
  isSame,
  type JsonFields,
  RECORD_TABLES,
  recordKey,
  type RecordRow,
  toOffer,
  toRecord,
} from "./accountRows"
import {
  assumedIn,
  calendarFromHere,
  calendarWithLink,
  setFields,
  translationOf,
} from "./workspaceRecords"

// The workspace of the screens, read from the rows of an account and saved into
// them. Each edit is saved with its rows of the queue, in one transaction.

const isSupport = (table: WorkspaceTable): table is SupportTable =>
  table === "timetables" || table === "meta"

/** The table of the account that holds a table of the workspace. */
export const sourceOf = (table: WorkspaceTable) =>
  isSupport(table) ? table : translationOf(table).kind

export const rowsForScreens = <T extends WorkspaceTable>(
  table: T,
  found: readonly object[],
) => {
  const { toRow } = isSupport(table)
    ? { toRow: (row: object) => row }
    : translationOf(table)
  return (found as RecordRow[]).map(toRow) as WorkspaceRows[T][]
}

export async function readWorkspace<T extends WorkspaceTable>(
  draft: AccountDraft,
  table: T,
) {
  const source = sourceOf(table)
  await draft.load(source)
  return rowsForScreens(table, draft.rowsOf(source))
}

/** See `TableAccess`. The table was read before. */
export const readAssumed =
  (draft: AccountDraft) =>
  (table: WorkspaceTable, key: string): readonly string[] => {
    if (isSupport(table)) return []
    const { kind, recordOf } = translationOf(table)
    const present = draft.rowOf(
      kind,
      recordKey({ kind, record: recordOf(key) }),
    )
    return present ? assumedIn(table, present) : []
  }

/** Makes room in a full storage, without what the server cannot send again. */
export async function dropTimetables(draft: AccountDraft) {
  const calendars = await readWorkspace(draft, "calendars")
  const timetables = await readWorkspace(draft, "timetables")
  for (const { token } of timetables.filter(canComeAgain(calendars)))
    draft.write("timetables", token, null)
}

const isTaskOf =
  (event: string) =>
  ({ kind, fields }: LocalRecord | OfferedText) => {
    const owner = fields.owner as { personalEvent?: string } | null | undefined
    return kind === "task" && owner?.personalEvent === event
  }

export type EditContext = {
  queueEdit: QueueEdit
  now: () => string
  newId: () => string
}

type Operations = ReturnType<typeof openOperations>

/**
 * Saves what the engine adds to an edit, before the edit itself. `records` are
 * the items that it changes, as they are. `without` are the rows of the queue
 * that this edit does not touch.
 */
async function queue(
  draft: AccountDraft,
  { queueEdit, now, newId }: EditContext,
  operations: Operations,
  edit: Edit,
  records: readonly RecordRow[],
  without: readonly QueueRow[] = [],
) {
  if (isOfThisBrowser(edit)) return
  await Promise.all([draft.load("queue"), draft.load("offers")])
  const keys = new Set([edit, ...records].map(recordKey))
  const isIts = (ref: RecordRef) => keys.has(recordKey(ref))
  const withoutIds =
    without.length > 0 ? new Set(without.map(({ id }) => id)) : null
  const rows = draft
    .rowsOf("queue")
    .filter((row) => isIts(row) && (!withoutIds || !withoutIds.has(row.id)))
    .sort((a, b) => a.order - b.order)
    .map(({ order: _, ...row }) => row)
  const hasTasks = edit.do === "delete" && edit.kind === "personalEvent"
  const isItsTask = isTaskOf(edit.record)
  const offers = draft
    .rowsOf("offers")
    .map(toOffer)
    .filter(
      (offer) =>
        !offer.closed && (isIts(offer) || (hasTasks && isItsTask(offer))),
    )
  const { run } = operations
  const ops = queueEdit(edit, {
    memory: stateOf(draft, "memory"),
    rows,
    records: records.map(toRecord),
    offers,
    now: now(),
    newId,
  })
  for (const operation of ops) await run(operation)
}

const MARK_CHOICES = ["exam", "hidden"]

/**
 * Gives each mark that no account can take a refused creation, which is never
 * sent: it then counts among what a sign-out would lose.
 */
export async function noteUnsendable(
  draft: AccountDraft,
  { now, newId }: EditContext,
  operations: Operations = openOperations(draft),
) {
  const memory = stateOf(draft, "memory")
  if (!memory || memory.status === "deleted") return
  await Promise.all([draft.load("classMark"), draft.load("queue")])
  const unsendableQueue = draft.rowsOf("queue").filter(isOfThisBrowser)
  const unsendableMarks = draft.rowsOf("classMark").filter(isOfThisBrowser)
  if (unsendableQueue.length === 0 && unsendableMarks.length === 0) return
  const noted = new Map(
    unsendableQueue
      .sort((a, b) => a.order - b.order)
      .map((row) => [row.record, row]),
  )
  const { run } = operations
  for (const mark of unsendableMarks) {
    const { kind, record } = mark
    const fields = MARK_CHOICES.filter(
      (name) => (mark.fields[name] ?? null) !== null,
    )
    const row = noted.get(record)
    if (fields.length === 0) continue
    noted.delete(record)
    if (row && isSame(row.fields, fields)) continue
    const refused = {
      id: row?.id ?? newId(),
      kind,
      record,
      action: "create",
      fields,
      at: now(),
      seen: memory.position,
      replaces: [],
      accepted: null,
      refused: [{ field: null, reason: "too_long" }],
    } as const
    await run({ do: "queue", row: refused })
  }
  await run({ do: "unqueue", ids: [...noted.values()].map(({ id }) => id) })
}

/** Removes an item, if the account lets one go. An event goes with its tasks. */
async function removeItem(
  draft: AccountDraft,
  context: EditContext,
  operations: Operations,
  table: ItemTable,
  key: string,
) {
  const { kind, recordOf } = translationOf(table)
  const ref = { kind, record: recordOf(key) }
  const present = await findRecord(draft, ref)
  if (!present || !KINDS[kind].deletable) return
  await draft.load("task")
  const tasks =
    kind === "personalEvent"
      ? draft.rowsOf("task").filter(isTaskOf(ref.record))
      : []
  const items = [present, ...tasks]
  await queue(draft, context, operations, { do: "delete", ...ref }, items)
  items.forEach(operations.removeRow)
}

/**
 * The fields of `row` that differ from those shown. One that is gone was taken
 * away by an undo: the account may have it, and only knows a cleared field.
 */
function changesOf(shown: Record<string, unknown>, row: object): JsonFields {
  const given = setFields({ ...row })
  const cleared = Object.keys(shown)
    .filter((name) => !(name in given) && (shown[name] ?? null) !== null)
    .map((name) => [name, null] as const)
  const changed = Object.entries(given).filter(
    ([name, value]) => !isSame(value, shown[name]),
  )
  return Object.fromEntries([...cleared, ...changed])
}

/**
 * Another link behind a calendar of the account. Only a creation carries one, so
 * the calendar is sent as one again, shown, with what the student changed in it:
 * the values that nobody changed here may be newer in the account. A value that
 * the server refused stays refused until the student changes it.
 */
async function queueNewLink(
  draft: AccountDraft,
  context: EditContext,
  operations: Operations,
  item: RecordRow,
  present: RecordRow,
  changed: readonly string[],
) {
  await draft.load("queue")
  const waiting = draft
    .rowsOf("queue")
    .filter(
      ({ kind, record, accepted }) =>
        kind === item.kind && record === item.record && accepted === null,
    )
    .sort((a, b) => a.order - b.order)
  const without = waiting.filter(
    ({ action, fields, refused }) =>
      action === "set" &&
      refused.some(({ field }) => field !== null) &&
      !fields.some((name) => changed.includes(name)),
  )
  const names = new Set([
    "visible",
    ...changed,
    ...waiting.flatMap((row) => (without.includes(row) ? [] : row.fields)),
  ])
  const fields = Object.entries(item.fields).filter(([name]) => names.has(name))
  const edit: Edit = {
    do: "create",
    ...toRecord(item),
    fields: Object.fromEntries(fields),
  }
  await queue(draft, context, operations, edit, [present], without)
}

/**
 * What the device wrote by itself, then what the student typed: two edits, so that
 * the first one never wins over what is in the account. The first one makes a new
 * item, whole.
 */
async function queueApart(
  draft: AccountDraft,
  context: EditContext,
  operations: Operations,
  item: RecordRow,
  fields: JsonFields,
  isRepair: (field: string) => boolean,
  present?: RecordRow,
) {
  const pick = (isWanted: (field: string) => boolean): JsonFields =>
    Object.fromEntries(
      Object.entries(fields).filter(([name]) => isWanted(name)),
    )
  const repaired = pick(isRepair)
  const typed = pick((name) => !isRepair(name))
  const isRepaired = Object.keys(repaired).length > 0
  const { kind, record } = item
  const change = { do: "change", kind, record } as const
  if (!present) {
    const created = { do: "create", ...toRecord(item) } as const
    if (!isRepaired) return queue(draft, context, operations, created, [])
    await queue(draft, context, operations, { ...created, isRepair: true }, [])
  } else if (isRepaired) {
    const edit = { ...change, fields: repaired, isRepair: true } as const
    await queue(draft, context, operations, edit, [present])
  }
  if (Object.keys(typed).length > 0)
    await queue(draft, context, operations, { ...change, fields: typed }, [
      present ?? item,
    ])
}

/** Saves the fields of `row` that the account does not hold yet. */
async function saveItem(
  draft: AccountDraft,
  context: EditContext,
  operations: Operations,
  table: ItemTable,
  key: string,
  row: object,
  isRepair: (field: string) => boolean,
) {
  const { putRow } = operations
  const { kind, recordOf, toRow, toAccount, required } = translationOf(table)
  const ref = { kind, record: recordOf(key) }
  const present = await findRecord(draft, ref)
  const shown: Record<string, unknown> = present ? { ...toRow(present) } : {}
  // Filled with the very value that a screen shows, the account learns it.
  if (present)
    for (const name of assumedIn(table, present))
      if (isRepair(name)) delete shown[name]
  const { fields: part, local } = toAccount(changesOf(shown, row))
  const fields = setFields(part)
  if (!present) {
    const created: RecordRow = {
      ...ref,
      key: recordKey(ref),
      local,
      fields: { ...required?.(key), ...fields } as Fields,
      ...(kind === "calendar" && {
        calendar: calendarFromHere(
          ref.record,
          fields,
          local ?? {},
          context.now(),
        ),
      }),
    }
    await queueApart(draft, context, operations, created, fields, isRepair)
    return putRow(created)
  }
  // Written once: the copy of the class that the account has stays.
  if (present.fields.class) delete fields.class
  const isNewLink = local?.token !== undefined
  const saved: RecordRow = {
    ...present,
    ...(isNewLink && {
      calendar: calendarWithLink(present, local, context.now()),
    }),
    fields: {
      ...present.fields,
      ...(isNewLink && { visible: true }),
      ...fields,
    },
    local: { ...present.local, ...local },
  }
  if (isNewLink)
    await queueNewLink(
      draft,
      context,
      operations,
      saved,
      present,
      Object.keys(fields),
    )
  else
    await queueApart(
      draft,
      context,
      operations,
      saved,
      fields,
      (name) => name === "class" || isRepair(name),
      present,
    )
  putRow(saved)
}

const taskRows = async (
  draft: AccountDraft,
  table: WorkspaceTable,
  key: string,
) =>
  table === "tasks"
    ? (await readWorkspace(draft, table)).filter(({ id }) => id === key)
    : []

/** For rows that come from no edit. */
const oneEdit = (writes: TableWrites): WrittenEdit => ({
  writes,
  order: [...writes].flatMap(([table, rows]) =>
    [...rows.keys()].map((key) => [table, key] as const),
  ),
  isRepair: () => false,
})

async function saveEdit(
  draft: AccountDraft,
  context: EditContext,
  operations: Operations,
  { writes, order, isRepair }: WrittenEdit,
) {
  const isRemoved = (event: unknown) =>
    typeof event === "string" &&
    writes.get("personalEvents")?.get(event) === null
  for (const [table, key] of order) {
    const row = writes.get(table)?.get(key)
    if (isSupport(table)) draft.write(table, key, row ?? null)
    else if (row)
      await saveItem(draft, context, operations, table, key, row, (field) =>
        isRepair(table, key, field),
      )
    else {
      // A task removed with its event is not an edit of its own.
      const [task] = await taskRows(draft, table, key)
      if (!isRemoved(task?.owner))
        await removeItem(draft, context, operations, table, key)
    }
  }
}

/** Puts `writes` in the draft, as the edits that they are. */
export async function saveWorkspace(
  draft: AccountDraft,
  context: EditContext,
  writes: TableWrites,
  edits: readonly WrittenEdit[] = [oneEdit(writes)],
) {
  const operations = openOperations(draft)
  for (const edit of edits) await saveEdit(draft, context, operations, edit)
  if (!RECORD_TABLES.some((table) => draft.writes.has(table))) return
  await noteUnsendable(draft, context, operations)
  bumpRevision(draft)
}
