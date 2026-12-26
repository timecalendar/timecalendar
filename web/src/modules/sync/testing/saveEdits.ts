import type { Edit, KindName } from "@timecalendar/client-core/sync"
import type {
  Backend,
  TableWrites,
  WrittenEdit,
} from "../../calendar/store/workspaceBackend"
import {
  type ItemTable,
  keyOf,
  type WorkspaceRows,
} from "../../calendar/store/workspaceRows"
import { recordKey } from "../store/accountRows"
import { translationOf } from "../store/workspaceRecords"

const TABLES: Record<KindName, ItemTable> = {
  calendar: "calendars",
  subject: "subjects",
  classMark: "classMarks",
  personalEvent: "personalEvents",
  task: "tasks",
  dateMark: "dateMarks",
}

/** Saves edits as the screens do: rows of the workspace, in one transaction. */
export const saveEdits = (
  workspace: Backend<WorkspaceRows>,
  edits: readonly Edit[],
) =>
  workspace.transaction(async ({ all, save }) => {
    const writes: TableWrites = new Map()
    const order: [ItemTable, string][] = []
    const typed = new Set<string>()
    const repaired = new Set<string>()
    const idOf = (...field: string[]) => field.join(" ")
    for (const edit of edits) {
      const table = TABLES[edit.kind as KindName]
      const { toRow } = translationOf(table)
      const { kind, record } = edit
      const fields = edit.do === "delete" ? {} : edit.fields
      const row = toRow({ kind, record, fields, key: recordKey(edit) })
      const key = keyOf(table, row)
      const saved = (await all(table)).find((it) => keyOf(table, it) === key)
      const written = writes.get(table) ?? new Map<string, object | null>()
      const present = written.get(key) ?? saved
      const names = new Set(Object.keys(fields))
      const noted = edit.do !== "delete" && edit.isRepair ? repaired : typed
      for (const name of names) noted.add(idOf(table, key, name))
      const changes = Object.fromEntries(
        Object.entries(row).filter(([name]) => !present || names.has(name)),
      )
      if (!written.has(key)) order.push([table, key])
      writes.set(
        table,
        written.set(
          key,
          edit.do === "delete" ? null : { ...present, ...changes },
        ),
      )
    }
    const isRepair: WrittenEdit["isRepair"] = (...field) =>
      repaired.has(idOf(...field)) && !typed.has(idOf(...field))
    await save(writes, [{ writes, order, isRepair }])
  })
