import { isKnownKind, KINDS, type QueueEdit, type QueueRow } from "../contract"
import { getOffersDeletedHere } from "./offers"
import { getReplaced, isOnlyHere, renew } from "./rows"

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

/**
 * A creation that was refused changes nothing on the server, so it is sent again
 * when the student corrects it, with what was refused because of it. Each keeps
 * its time: only the corrected field was typed now.
 */
function createAgain(
  rows: readonly QueueRow[],
  changed: readonly string[],
  newId: () => string,
): Operations {
  const creation = rows.find(
    ({ action, accepted }) => action === "create" && accepted === null,
  )
  const isCorrected = (creation?.refused ?? []).some(
    ({ field }) => field === null || changed.includes(field),
  )
  if (!creation || !isCorrected) return []
  const again = [
    { ...creation, fields: [...new Set([...creation.fields, ...changed])] },
    ...rows.filter(
      (row) =>
        isRefusedWhole(row) && !row.fields.some((one) => changed.includes(one)),
    ),
  ]
  return again.flatMap((row) => [
    { do: "unqueue", ids: [row.id] },
    { do: "queue", row: renew(row, newId()) },
  ])
}

function change(
  edit: Extract<Parameters<QueueEdit>[0], { do: "change" }>,
  { memory, rows, now, newId }: Context,
): Operations {
  const position = memory?.position ?? 0
  const ref = { kind: edit.kind, record: edit.record }
  const changed = Object.keys(edit.fields)
  const edits = changed.flatMap((field) => {
    // A creation not accepted yet stays, because the server needs it before this
    // row. It is not replaced then, so its id is not listed.
    const before = rows.filter(
      (row) =>
        isAbout(row, field) && !(row.action === "create" && isOnlyHere(row)),
    )
    return replaceRows(
      {
        ...ref,
        id: newId(),
        action: "set",
        fields: [field],
        at: now,
        seen: Math.max(position, getOwnVersion(rows, field)),
      },
      { replaced: before, removed: before.filter(isOnlyHere) },
    )
  })
  return [...createAgain(rows, changed, newId), ...edits]
}

/**
 * What waits here may hide a newer value of the account: a repair after a
 * comparison, a refused text. A deletion saw no more than the screen showed,
 * otherwise the server would throw that value away without offering it back.
 */
const getSeen = (position: number, rows: readonly QueueRow[]) =>
  Math.min(position, ...rows.filter(isOnlyHere).map(({ seen }) => seen))

function queueRows(
  edit: Parameters<QueueEdit>[0],
  context: Context,
): Operations {
  const { memory, rows, now, newId } = context
  if (!memory || memory.status === "deleted") return []
  if (edit.do === "change") return change(edit, context)

  const { kind, record } = edit
  const head = { kind, record, at: now, seen: memory.position }
  if (edit.do === "create") {
    const fields = Object.keys(edit.fields)
    // The rows of an item that was lost may hold other fields. The server throws
    // away what is replaced, and a copy of this device would keep its value.
    const replaced = rows.filter((row) =>
      row.fields.every((field) => fields.includes(field)),
    )
    return replaceRows(
      { ...head, id: newId(), action: "create", fields },
      { replaced, removed: rows.filter(isOnlyHere) },
    )
  }
  if (memory.status === "kept" || !isDeletable(kind))
    return rows.length > 0
      ? [{ do: "unqueue", ids: rows.map(({ id }) => id) }]
      : []
  return replaceRows(
    {
      ...head,
      id: newId(),
      action: "delete",
      fields: [],
      seen: getSeen(memory.position, rows),
    },
    { replaced: rows, removed: rows },
  )
}

/**
 * For the write function of each app. See `QueueEdit`.
 *
 * Deleting an event deletes its tasks on the server too: one edit is enough, with
 * the records, the rows and the open offers of its tasks beside its own.
 */
export const queueEdit: QueueEdit = (edit, context) => [
  ...(edit.do === "delete" ? getOffersDeletedHere(edit, context) : []),
  ...queueRows(edit, context),
]
