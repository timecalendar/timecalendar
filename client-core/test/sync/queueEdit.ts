import type {
  Edit,
  QueueEdit,
  QueueRow,
  SyncOperation,
} from "../../src/sync/contract"

type Context = Parameters<QueueEdit>[1]

/** The open offers of the tasks of a deleted event become the one of the event. */
function moveOffers(edit: Edit, { records, offers, now }: Context) {
  const event = records.find(({ kind }) => kind === "personalEvent")
  if (edit.do !== "delete" || !event || offers.length === 0) return []
  const { kind, record, fields } = event
  const offered = offers.flatMap((offer) =>
    offer.kind === "task"
      ? [{ kind: offer.kind, record: offer.record, fields: offer.fields }]
      : offer.tasks,
  )
  const tasks = [...records.filter((one) => one !== event), ...offered]
  const offer = { kind, record, fields, tasks, deletedHere: true }
  return [
    ...offers.map((one) => ({ do: "dropOffer" as const, offer: one })),
    {
      do: "offer" as const,
      offer: { ...offer, offeredAt: now, closed: false },
    },
  ] satisfies SyncOperation[]
}

/**
 * The least that `STORAGE_CASES` ask of the write function of an app. The
 * engine (T19) has the real one: an app uses that one.
 */
export const queueEdit: QueueEdit = (edit, context) => [
  ...moveOffers(edit, context),
  ...queueRows(edit, context),
]

function queueRows(edit: Edit, context: Context) {
  const { memory, rows, now, newId } = context
  if (!memory || memory.status === "deleted") return []
  if (memory.status === "kept" && edit.do === "delete") return []
  const waiting = rows.filter(({ accepted }) => accepted === null)
  const add = (
    action: QueueRow["action"],
    fields: readonly string[],
    replaced: readonly QueueRow[],
  ) => {
    const row: QueueRow = {
      kind: edit.kind,
      record: edit.record,
      id: newId(),
      action,
      fields,
      at: now,
      seen: memory.position,
      replaces: replaced.flatMap(({ id, replaces }) => [...replaces, id]),
      accepted: null,
      refused: [],
    }
    return [
      { do: "unqueue" as const, ids: replaced.map(({ id }) => id) },
      { do: "queue" as const, row },
    ]
  }
  if (edit.do === "create") return add("create", Object.keys(edit.fields), [])
  if (edit.do === "delete") return add("delete", [], waiting)
  return Object.keys(edit.fields).flatMap((name) => {
    const replaced = waiting.filter(
      ({ action, fields }) => action === "set" && fields[0] === name,
    )
    return add("set", [name], replaced)
  })
}
