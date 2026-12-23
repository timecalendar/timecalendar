import type { DatabaseSync, SQLInputValue } from "node:sqlite"
import type { Data, Kind } from "./shared.ts"

// Maps synced records to the app's own tables. This file is needed by every variant.
type Table = { table: string; pk: string; columns: Record<string, string | [string, string]>; defaults?: Record<string, string> }
const EPOCH = "1970-01-01T00:00:00.000Z"
export const TABLES: Record<Kind, Table> = {
  calendar: { table: "user_calendars", pk: "id", columns: { token: "token", name: "name", visible: "visible", createdAt: "created_at", schoolName: "school_name", schoolId: "school_id" }, defaults: { last_updated_at: EPOCH } },
  personalEvent: { table: "personal_events", pk: "uid", columns: { title: "title", color: "color", time: ["starts_at", "ends_at"], location: "location", description: "description" }, defaults: { exported_at: EPOCH } },
  checklistItem: { table: "checklist_items", pk: "uuid", columns: { eventUid: "event_uid", content: "content", isChecked: "is_checked", position: "position" }, defaults: { order: "0" } },
  hidden: { table: "hidden_events", pk: "key", columns: { hidden: "hidden" } },
  exam: { table: "exam_choices", pk: "key", columns: { choice: "choice" } },
  subject: { table: "subject_overrides", pk: "normalized_key", columns: { rawTitle: "raw_title", customTitle: "custom_title", customColor: "custom_color", emoji: "emoji", note: "note" }, defaults: { updated_at: EPOCH } },
}
export const KIND_NAMES = Object.keys(TABLES) as Kind[]
const BOOLEANS = new Set(["visible", "isChecked", "hidden"])

export class LocalStore {
  readonly db: DatabaseSync
  /** Fields this app version does not know, as "kind.field". */
  hiddenFields: ReadonlySet<string>
  constructor(db: DatabaseSync, hiddenFields: ReadonlySet<string> = new Set()) {
    this.db = db
    this.hiddenFields = hiddenFields
  }

  private fields(kind: Kind) {
    return Object.entries(TABLES[kind].columns).filter(([f]) => !this.hiddenFields.has(`${kind}.${f}`))
  }

  private decode(kind: Kind, row: Record<string, unknown>): Data {
    const data: Data = {}
    for (const [field, column] of this.fields(kind)) {
      if (Array.isArray(column)) data[field] = { startsAt: row[column[0]], endsAt: row[column[1]] }
      else data[field] = BOOLEANS.has(field) ? row[column] === 1 : row[column]
    }
    return data
  }

  get(kind: Kind, key: string): Data | undefined {
    const row = this.db.prepare(`SELECT * FROM ${TABLES[kind].table} WHERE ${TABLES[kind].pk} = ?`).get(key)
    return row && this.decode(kind, row)
  }

  list(kind: Kind): Map<string, Data> {
    const { table, pk } = TABLES[kind]
    return new Map(this.db.prepare(`SELECT * FROM ${table} ORDER BY ${pk}`).all().map((row) => [String(row[pk]), this.decode(kind, row)]))
  }

  /** Inserts the record, or updates only the given fields. Unknown fields are ignored. */
  put(kind: Kind, key: string, data: Data): void {
    const { table, pk, defaults } = TABLES[kind]
    const values: Record<string, SQLInputValue> = {}
    for (const [field, column] of this.fields(kind)) {
      if (!(field in data)) continue
      const value = data[field]
      if (Array.isArray(column)) [values[column[0]], values[column[1]]] = [(value as Data).startsAt as string, (value as Data).endsAt as string]
      else values[column] = typeof value === "boolean" ? Number(value) : (value as string | null)
    }
    const names = Object.keys(values)
    if (this.get(kind, key)) {
      if (names.length > 0) this.db.prepare(`UPDATE ${table} SET ${names.map((n) => `"${n}" = ?`).join(", ")} WHERE ${pk} = ?`).run(...Object.values(values), key)
      return
    }
    const all = { [pk]: key, ...defaults, ...values }
    this.db.prepare(`INSERT INTO ${table} (${Object.keys(all).map((n) => `"${n}"`).join(", ")}) VALUES (${Object.keys(all).map(() => "?").join(", ")})`).run(...Object.values(all))
  }

  delete(kind: Kind, key: string): void {
    this.db.prepare(`DELETE FROM ${TABLES[kind].table} WHERE ${TABLES[kind].pk} = ?`).run(key)
  }

  clear(): void {
    for (const kind of KIND_NAMES) this.db.exec(`DELETE FROM ${TABLES[kind].table}`)
  }

  transaction<T>(body: () => T): T {
    this.db.exec("BEGIN IMMEDIATE")
    try {
      const result = body()
      this.db.exec("COMMIT")
      return result
    } catch (error) {
      if (this.db.isOpen && this.db.isTransaction) this.db.exec("ROLLBACK")
      throw error
    }
  }
}
