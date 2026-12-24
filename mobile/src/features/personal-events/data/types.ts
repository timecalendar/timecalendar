import { isoToDate, nullToUndef, type personalEvents } from "@/db"

// The domain type the feature exposes, and the pure row→domain mapper that
// isolates the TEXT-ISO storage format (D4) from ergonomic domain types (D7).
//
// The row type is Drizzle's inferred shape (TEXT ISO-8601 date strings); the
// domain type exposes `Date` for the three timestamps, so consumers never touch
// the string format. The mapper is pure (no `db`) so it unit-tests exhaustively
// without any SQLite mock.

// Only what this mapper reads: the cloud sync columns belong to `@/db`.
type PersonalEventRow = Omit<
  typeof personalEvents.$inferSelect,
  "exam" | "fieldStates"
>

export interface PersonalEvent {
  uid: string
  title: string
  color: string
  startsAt: Date
  endsAt: Date
  exportedAt: Date
  location: string | undefined
  description: string | undefined
}

// Parse a stored row into the domain type: TEXT ISO strings → Date, null
// location/description → undefined.
export function rowToEvent(row: PersonalEventRow): PersonalEvent {
  return {
    uid: row.uid,
    title: row.title,
    color: row.color,
    startsAt: isoToDate(row.startsAt),
    endsAt: isoToDate(row.endsAt),
    exportedAt: isoToDate(row.exportedAt),
    location: nullToUndef(row.location),
    description: nullToUndef(row.description),
  }
}
