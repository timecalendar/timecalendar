import type { Edit, QueueEdit, QueueRow } from "@timecalendar/client-core/sync"

type Context = Parameters<QueueEdit>[1]

/**
 * A stand-in for the `queueEdit` of the engine: the least that the contract
 * asks. An edit takes the place of the one that waits on the same field.
 */
export const queueEdit: QueueEdit = (edit, context) => [
  ...moveOffers(edit, context),
  ...queueRows(edit, context),
]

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
  const offer = {
    kind,
    record,
    fields,
    tasks: [...records.filter((one) => one !== event), ...offered],
    deletedHere: true,
    offeredAt: now,
    closed: false,
  }
  return [
    ...offers.map((one) => ({ do: "dropOffer" as const, offer: one })),
    { do: "offer" as const, offer },
  ]
}

function queueRows(edit: Edit, { memory, rows, now, newId }: Context) {
  if (!memory || memory.status === "deleted") return []
  if (memory.status === "kept" && edit.do === "delete") return []
  const waiting = rows.filter(({ accepted }) => accepted === null)
  const add = (
    action: QueueRow["action"],
    fields: readonly string[],
    replaced: readonly QueueRow[],
  ) => [
    { do: "unqueue" as const, ids: replaced.map(({ id }) => id) },
    {
      do: "queue" as const,
      row: {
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
      },
    },
  ]
  if (edit.do === "create")
    return add("create", Object.keys(edit.fields), waiting)
  if (edit.do === "delete") return add("delete", [], waiting)
  return Object.keys(edit.fields).flatMap((name) =>
    add(
      "set",
      [name],
      waiting.filter(
        ({ action, fields }) => action === "set" && fields[0] === name,
      ),
    ),
  )
}
