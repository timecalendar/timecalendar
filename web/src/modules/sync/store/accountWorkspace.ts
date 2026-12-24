import {
  type Edit,
  type Fields,
  KINDS,
  type LocalRecord,
  type OfferedText,
  type QueueEdit,
  type RecordRef,
} from "@timecalendar/client-core/sync"
import type {
  TableWrites,
  WriteHistory,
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
  queueOf,
  stateOf,
} from "./accountOperations"
import {
  isOfThisBrowser,
  isSame,
  type JsonFields,
  RECORD_TABLES,
  recordKey,
  type RecordRow,
  toRecord,
} from "./accountRows"
import {
  calendarAfter,
  calendarFromHere,
  setFields,
  translationOf,
} from "./workspaceRecords"

// The workspace of the screens, read from the rows of an account and saved into
// them. Each edit is saved with its rows of the queue, in one transaction.

export const isSupport = (table: WorkspaceTable): table is SupportTable =>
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

/**
 * Saves what the engine adds to an edit, before the edit itself. `records` are
 * the items that it changes, as they are.
 */
async function queue(
  draft: AccountDraft,
  { queueEdit, now, newId }: EditContext,
  edit: Edit,
  records: readonly RecordRow[],
  { isRepair = false } = {},
) {
  if (isOfThisBrowser(edit)) return
  await draft.load("queue")
  await draft.load("offers")
  const keys = new Set([edit, ...records].map(recordKey))
  const isIts = (ref: RecordRef) => keys.has(recordKey(ref))
  const rows = queueOf(draft)
    .filter(isIts)
    .map(({ order: _, ...row }) => row)
  const hasTasks = edit.do === "delete" && edit.kind === "personalEvent"
  const isItsTask = isTaskOf(edit.record)
  const offers = draft
    .rowsOf("offers")
    .map(({ offer }) => offer)
    .filter(
      (offer) =>
        !offer.closed && (isIts(offer) || (hasTasks && isItsTask(offer))),
    )
  const { run } = openOperations(draft)
  const operations = queueEdit(edit, {
    memory: stateOf(draft, "memory"),
    rows,
    records: records.map(toRecord),
    offers,
    now: now(),
    newId,
  })
  for (const operation of operations) {
    const isNew =
      operation.do === "queue" &&
      !rows.some(({ id }) => id === operation.row.id)
    // Nobody edited this now: it must not replace what the account holds.
    await run(
      isRepair && isNew
        ? { do: "queue", row: { ...operation.row, at: null } }
        : operation,
    )
  }
}

const MARK_CHOICES = ["exam", "hidden"]

/**
 * Gives each mark that no account can take a refused creation, which is never
 * sent: it then counts among what a sign-out would lose.
 */
export async function noteUnsendable(
  draft: AccountDraft,
  { now, newId }: EditContext,
) {
  const memory = stateOf(draft, "memory")
  if (!memory || memory.status === "deleted") return
  await draft.load("classMark")
  await draft.load("queue")
  const noted = new Map(
    queueOf(draft)
      .filter(isOfThisBrowser)
      .map((row) => [row.record, row]),
  )
  const { run } = openOperations(draft)
  for (const mark of draft.rowsOf("classMark").filter(isOfThisBrowser)) {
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
  await queue(draft, context, { do: "delete", ...ref }, items)
  items.forEach(openOperations(draft).removeRow)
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

/** Saves the fields of `row` that the account does not hold yet. */
async function saveItem(
  draft: AccountDraft,
  context: EditContext,
  table: ItemTable,
  key: string,
  row: object,
  isRepair: boolean,
) {
  const { putRow } = openOperations(draft)
  const { kind, recordOf, toRow, toAccount, required } = translationOf(table)
  const ref = { kind, record: recordOf(key) }
  const present = await findRecord(draft, ref)
  const shown: Record<string, unknown> = present ? { ...toRow(present) } : {}
  const { fields: part, local } = toAccount(changesOf(shown, row))
  const fields = setFields(part)
  if (!present) {
    const created: LocalRecord = {
      ...ref,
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
    await queue(draft, context, { do: "create", ...created }, [], { isRepair })
    return putRow({ ...created, key: recordKey(ref), local })
  }
  // Written once: the copy of the class that the account has stays.
  if (present.fields.class) delete fields.class
  const { class: copy, ...others } = fields
  const change = (changed: JsonFields) =>
    ({ do: "change", ...ref, fields: changed }) as const
  if (copy)
    await queue(draft, context, change({ class: copy }), [present], {
      isRepair: true,
    })
  if (Object.keys(others).length > 0)
    await queue(draft, context, change(others), [present], { isRepair })
  const calendar = calendarAfter(present, local, context.now())
  putRow({
    ...present,
    ...(calendar !== undefined && { calendar }),
    fields: { ...present.fields, ...fields },
    local: { ...present.local, ...local },
  })
}

const taskRows = async (
  draft: AccountDraft,
  table: WorkspaceTable,
  key: string,
) =>
  table === "tasks"
    ? (await readWorkspace(draft, table)).filter(({ id }) => id === key)
    : []

/** Every row of `writes`, for those that come from no edit. */
const orderOf = (writes: TableWrites) =>
  [...writes].flatMap(([table, rows]) =>
    [...rows.keys()].map((key) => [table, key] as const),
  )

/** Puts `writes` in the draft, as the edits that they are. */
export async function saveWorkspace(
  draft: AccountDraft,
  context: EditContext,
  writes: TableWrites,
  history: Partial<WriteHistory> = {},
) {
  const { order = orderOf(writes), copies } = history
  const isRemoved = (event: unknown) =>
    typeof event === "string" &&
    writes.get("personalEvents")?.get(event) === null
  for (const [table, key] of order) {
    const row = writes.get(table)?.get(key)
    if (isSupport(table)) draft.write(table, key, row ?? null)
    else if (row) {
      const isCopy = table === "subjects" && copies?.has(key) === true
      await saveItem(draft, context, table, key, row, isCopy)
    } else {
      // A task removed with its event is not an edit of its own.
      const [task] = await taskRows(draft, table, key)
      if (!isRemoved(task?.owner)) await removeItem(draft, context, table, key)
    }
  }
  if (!RECORD_TABLES.some((table) => draft.writes.has(table))) return
  await noteUnsendable(draft, context)
  bumpRevision(draft)
}
