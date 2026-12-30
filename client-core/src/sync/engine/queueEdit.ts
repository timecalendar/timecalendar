import { ACCOUNT_LIMITS } from "../../limits"
import {
  isKnownKind,
  KINDS,
  type QueueEdit,
  type QueueRow,
  type RecordRef,
} from "../contract"
import { getOffersDeletedHere } from "./offers"
import {
  getReplaced,
  hasAccount,
  isDeleting,
  isLaterThan,
  isMove,
  isOnlyHere,
  keyOf,
  renew,
} from "./rows"

type Context = Parameters<QueueEdit>[1]
type Operations = ReturnType<QueueEdit>

const isDeletable = (kind: string) =>
  !isKnownKind(kind) || KINDS[kind].deletable

/** One row in place of others, which it lists. */
const replaceRows = (
  row: Omit<QueueRow, "replaces" | "accepted" | "refused">,
  { replaced, removed }: Record<"replaced" | "removed", readonly QueueRow[]>,
): Operations => [
  ...(removed.length > 0
    ? [{ do: "unqueue", ids: removed.map(({ id }) => id) } as const]
    : []),
  {
    do: "queue",
    row: {
      ...row,
      replaces: getReplaced(replaced),
      accepted: null,
      refused: [],
    },
  },
]

const isAbout = (row: QueueRow, field: string) =>
  row.action !== "delete" && row.fields.includes(field)

/** A change of these fields says all that this row says. A deletion says no value. */
const isWithin = (row: QueueRow, names: readonly string[]) =>
  row.action === "delete" || row.fields.every((field) => names.includes(field))

/**
 * The version of this field that the device wrote itself, if any. What another
 * change did, or the same change on another field, says nothing about it.
 */
const getOwnVersion = (rows: readonly QueueRow[], field: string) =>
  Math.max(
    0,
    ...rows
      .filter((row) => row.accepted !== null && isAbout(row, field))
      .map(({ accepted }) => accepted ?? 0),
  )

/** Refused with the creation of its item, and not for its own value. */
const isRefusedWhole = ({ action, refused }: QueueRow) =>
  action === "set" && refused.some(({ field }) => field === null)

/** The same rows under new ids, as if they were never sent. */
const sendAgain = (
  rows: readonly QueueRow[],
  newId: () => string,
): Operations =>
  rows.flatMap((row) => [
    { do: "unqueue", ids: [row.id] },
    { do: "queue", row: renew(row, newId()) },
  ])

/** What was refused with the creation, but for the fields that change now. */
const getRefusedWith = (
  rows: readonly QueueRow[],
  changed: readonly string[],
) =>
  rows.filter(
    (row) =>
      isRefusedWhole(row) && !row.fields.some((one) => changed.includes(one)),
  )

/** The creation that the account does not have, as far as the device knows. */
const getOwnCreation = (rows: readonly QueueRow[]) =>
  rows.find((row) => row.action === "create" && isOnlyHere(row))

/**
 * A creation changed nothing on the server when it was refused, and may be sent
 * again with what was refused because of it. Each keeps its time: only the
 * fields of `changed` are typed now.
 */
const createAgain = (
  creation: QueueRow,
  rows: readonly QueueRow[],
  changed: readonly string[],
  newId: () => string,
): Operations =>
  sendAgain(
    [
      { ...creation, fields: [...new Set([...creation.fields, ...changed])] },
      ...getRefusedWith(rows, changed),
    ],
    newId,
  )

/**
 * The account took this creation and kept another value of the field, which is on no
 * screen here before its page comes: the creation hid it, and does not name it any more.
 */
const isLeftOut = (
  { action, accepted, fields }: QueueRow,
  field: string,
  position: number,
) =>
  action === "create" && (accepted ?? 0) > position && !fields.includes(field)

/**
 * A repair has no time: nobody typed it, so it never wins over an edit. When it replaces
 * an edit that still waits, that one was typed, and gives its time.
 */
const getRepairTime = (before: readonly QueueRow[]): QueueRow["at"] =>
  before.findLast((row) => isOnlyHere(row) && row.at !== null)?.at ?? null

/** One row for each field. */
function setFields(
  {
    kind,
    record,
    fields,
    isRepair,
  }: Extract<Parameters<QueueEdit>[0], { do: "create" | "change" }>,
  { memory, rows, now, newId }: Context,
): Operations {
  const position = memory?.position ?? 0
  return Object.keys(fields).flatMap((field) => {
    // A creation not accepted yet stays, because the server needs it before this
    // row. It is not replaced then, so its id is not listed.
    const own = rows.filter((row) => isAbout(row, field))
    const before = own.filter(
      (row) => !(row.action === "create" && isOnlyHere(row)),
    )
    // Whoever types saw what the screen showed. A repair saw nothing.
    const leftOut = isRepair
      ? rows.filter((row) => isLeftOut(row, field, position))
      : []
    return replaceRows(
      {
        kind,
        record,
        id: newId(),
        action: "set",
        fields: [field],
        at: isRepair ? getRepairTime(before) : now,
        // No more than what may hide another value of this field on the screen.
        seen: Math.max(
          Math.min(getSeen(position, own), ...leftOut.map(({ seen }) => seen)),
          getOwnVersion(own, field),
        ),
      },
      { replaced: before, removed: before.filter(isOnlyHere) },
    )
  })
}

function change(
  edit: Extract<Parameters<QueueEdit>[0], { do: "change" }>,
  context: Context,
): Operations {
  const { rows, newId } = context
  const changed = Object.keys(edit.fields)
  const creation = getOwnCreation(rows)
  const isCorrected = (creation?.refused ?? []).some(
    ({ field }) => field === null || changed.includes(field),
  )
  return [
    ...(creation && isCorrected
      ? createAgain(creation, rows, changed, newId)
      : []),
    ...setFields(edit, context),
  ]
}

/**
 * An item that this device already has is created again: a calendar that the
 * server lost, with a new link. What waits on its other fields stays, with its
 * own time. A creation that waits goes again under a new id, because the server
 * would answer the old one without looking at the new link.
 */
function addAgain(
  edit: Extract<Parameters<QueueEdit>[0], { do: "create" }>,
  context: Context,
): Operations {
  const { memory, rows, now, newId } = context
  const { kind, record, fields } = edit
  const changed = Object.keys(fields)
  const creation = getOwnCreation(rows)
  if (creation)
    return [
      ...createAgain(creation, rows, changed, newId),
      ...setFields(edit, context),
    ]
  const replaced = rows.filter((row) => isWithin(row, changed))
  return [
    ...replaceRows(
      {
        kind,
        record,
        id: newId(),
        action: "create",
        fields: changed,
        at: now,
        seen: memory?.position ?? 0,
      },
      { replaced, removed: replaced.filter(isOnlyHere) },
    ),
    ...sendAgain(getRefusedWith(rows, changed), newId),
  ]
}

/**
 * What waits here may hide a newer value of the account: a repair after a
 * comparison, a refused text. So may a change that was accepted while its page has
 * not come. A deletion saw no more than the screen showed, otherwise the server
 * would throw that value away without offering it back.
 */
const getSeen = (position: number, rows: readonly QueueRow[]) =>
  Math.min(
    position,
    ...rows.filter((row) => isLaterThan(row, position)).map(({ seen }) => seen),
  )

const EMPTY_ROWS: readonly QueueRow[] = []

function groupRowsByKey(
  rows: readonly QueueRow[],
): ReadonlyMap<string, readonly QueueRow[]> {
  const byKey = new Map<string, QueueRow[]>()
  for (const row of rows) {
    const key = keyOf(row)
    const list = byKey.get(key)
    if (list) list.push(row)
    else byKey.set(key, [row])
  }
  return byKey
}

/**
 * The tasks that the student saw on the event. The account may have another one there,
 * which this device hides, moved or lost: it is offered back with the event (D02).
 */
const getShownTasks = (
  { kind }: RecordRef,
  records: Context["records"],
): readonly string[] =>
  kind === "personalEvent"
    ? records
        .filter((one) => one.kind === "task")
        .slice(0, ACCOUNT_LIMITS.shownTasks)
        .map(({ record }) => record)
    : []

/**
 * The tasks of a deleted event that the account may have on another owner, each with its
 * move to this event, which the account did not take: the deletion of the event does not
 * reach them there. Also when the creation of the task waits too: it may be in the
 * account, and only its answer lost.
 */
const getMovedTasks = (
  event: RecordRef,
  records: Context["records"],
  rowsByKey: ReadonlyMap<string, readonly QueueRow[]>,
): readonly {
  readonly task: RecordRef
  readonly move: QueueRow
  readonly taskRows: readonly QueueRow[]
}[] => {
  const eventKey = keyOf(event)
  const moved: {
    readonly task: RecordRef
    readonly move: QueueRow
    readonly taskRows: readonly QueueRow[]
  }[] = []
  for (const task of records) {
    const taskKey = keyOf(task)
    if (taskKey === eventKey) continue
    const taskRows = rowsByKey.get(taskKey) ?? EMPTY_ROWS
    const move = taskRows.findLast((row) => isMove(row) && isOnlyHere(row))
    if (move) moved.push({ task, move, taskRows })
  }
  return moved
}

function queueRows(
  edit: Parameters<QueueEdit>[0],
  context: Context,
): Operations {
  const { memory, rows, records, now, newId } = context
  if (!hasAccount(memory)) return []
  if (edit.do === "change") return change(edit, context)

  const { kind, record } = edit
  const head = { kind, record, at: now, seen: memory.position }
  const editKey = keyOf(edit)
  if (edit.do === "create" && records.some((one) => keyOf(one) === editKey))
    return edit.isRepair
      ? change({ ...edit, do: "change" }, context)
      : addAgain(edit, context)
  if (edit.do === "create") {
    // In place of the deletion, this row would bring the item back everywhere.
    if (edit.isRepair && rows.some(isDeleting))
      throw new Error(
        `The ${kind} ${record} was deleted: what the device makes by itself needs another id`,
      )
    const fields = Object.keys(edit.fields)
    // The rows of an item that was lost may hold other fields. The server throws
    // away what is replaced, and a copy of this device would keep its value.
    const replaced = rows.filter((row) => isWithin(row, fields))
    return replaceRows(
      {
        ...head,
        id: newId(),
        action: "create",
        fields,
        ...(edit.isRepair && { at: null }),
      },
      { replaced, removed: rows.filter(isOnlyHere) },
    )
  }
  if (memory.status === "kept" || !isDeletable(kind))
    return rows.length > 0
      ? [{ do: "unqueue", ids: rows.map(({ id }) => id) }]
      : []
  const deleteOne = (
    ref: RecordRef,
    replaced: readonly QueueRow[],
    removed: readonly QueueRow[],
    fields: readonly string[],
    move?: QueueRow,
  ) =>
    replaceRows(
      {
        ...head,
        kind: ref.kind,
        record: ref.record,
        id: newId(),
        action: "delete",
        fields,
        ...(move && { at: move.at }),
        seen: getSeen(memory.position, replaced),
      },
      { replaced, removed },
    )
  const rowsByKey = groupRowsByKey(rows)
  return [
    ...deleteOne(edit, rows, rows, getShownTasks(edit, records)),
    // The student deleted the event: a later move of the task elsewhere stays (D02).
    ...getMovedTasks(edit, records, rowsByKey).flatMap(
      ({ task, move, taskRows }) =>
        deleteOne(task, taskRows, [], ["owner"], move),
    ),
  ]
}

/**
 * For the write function of each app. See `QueueEdit`.
 *
 * Deleting an event deletes its tasks on the server too: one edit is enough, with
 * the records, the rows and the open offers of its tasks beside its own. A task that
 * moved to this event gets a deletion of its own while the account did not take the move.
 */
export const queueEdit: QueueEdit = (edit, context) => [
  ...(edit.do === "delete" ? getOffersDeletedHere(edit, context) : []),
  ...queueRows(edit, context),
]
