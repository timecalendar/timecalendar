import { type checklistItems, isoToDate } from "@/db"

// The domain ChecklistItem type and the pure mapper that isolates the TEXT-ISO +
// integer-boolean storage format (ADR 024) from ergonomic domain types. Pure (no `db`,
// no React, no t()) so it unit-tests exhaustively without any SQLite mock.
//
// The three dates are NULLABLE (the Flutter model's createdAt/updatedAt/deletedAt
// are DateTime?) — null in the row ↔ undefined in the domain. `deletedAt` is a
// vestigial wire-format field kept only for verbatim importer fidelity (ADR 024 /
// decision 3 — delete is hard, deletedAt is never set or read by the app).

// Only what this mapper reads: the cloud sync columns belong to `@/db`.
type ChecklistItemRow = Omit<
  typeof checklistItems.$inferSelect,
  "fieldStates" | "owner" | "position"
>

export interface ChecklistItem {
  uuid: string
  /** The owning event's uid — a personal_events.uid OR a calendar_events.uid. */
  eventUid: string
  content: string
  isChecked: boolean
  /** Its place in its list, from 1. The row has a position instead. */
  order: number
  createdAt: Date | undefined
  updatedAt: Date | undefined
  deletedAt: Date | undefined
}

// Parse a stored row into the domain type: TEXT ISO strings → Date, null dates →
// undefined; `isChecked` is already a boolean (Drizzle's `mode: "boolean"`
// surfaces 0/1 as boolean).
export function rowToChecklistItem(
  row: ChecklistItemRow,
  order: number,
): ChecklistItem {
  return {
    uuid: row.uuid,
    // Legacy rows can be whitespace-padded; the domain uid is the trimmed one.
    eventUid: row.eventUid.trim(),
    content: row.content,
    isChecked: row.isChecked,
    order,
    createdAt: row.createdAt === null ? undefined : isoToDate(row.createdAt),
    updatedAt: row.updatedAt === null ? undefined : isoToDate(row.updatedAt),
    deletedAt: row.deletedAt === null ? undefined : isoToDate(row.deletedAt),
  }
}
