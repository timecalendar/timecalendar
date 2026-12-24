import type { QueueEdit, QueueRow } from "../../src/sync/contract"

/**
 * The least that `STORAGE_CASES` ask of the write function of an app. The
 * engine (T19) has the real one: an app uses that one.
 */
export const queueEdit: QueueEdit = (edit, context) => {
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
