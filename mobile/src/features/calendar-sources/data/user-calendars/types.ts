import type { CalendarForPublic } from "@/api/generated/timeCalendar.schemas"
import {
  type CalendarOnServer,
  dateToIso,
  isoToDate,
  nullToUndef,
  undefToNull,
  type userCalendars,
} from "@/db"

// The domain UserCalendar type, the pure row↔domain mappers, and the server-DTO
// mapper. They isolate the TEXT-ISO + integer-boolean storage format (ADR 018 /
// D5) from ergonomic domain types — pure (no `db`) so they unit-test
// exhaustively without any SQLite mock. calendarOnServer always gives a canonical UTC
// ISO-8601 string (toISOString()), the property the TEXT date columns rely on.
//
// This is the ONLY place the generated CalendarForPublic DTO type touches the
// data layer, and it lives in data/ (B-1, the data/-only-seam rule).

// Only what this mapper reads: the cloud sync columns belong to `@/db`.
type UserCalendarRow = Omit<
  typeof userCalendars.$inferSelect,
  | "color"
  | "fieldStates"
  | "serverName"
  | "subscriptionId"
  | "unavailableSince"
  | "awaitingClasses"
> & {
  awaitingClasses?: boolean
  subscriptionId?: string | null
  unavailableSince?: string | null
}

export interface UserCalendar {
  id: string
  /** Stays the same when the server gives the calendar another id. */
  subscriptionId?: string | undefined
  token: string
  name: string
  schoolName: string | undefined
  schoolId: string | undefined
  lastUpdatedAt: Date
  createdAt: Date
  visible: boolean
  awaitingClasses?: boolean
  /** Since when the server no longer has it. Its last classes stay here. */
  unavailableSince?: Date | undefined
}

// Parse a stored row into the domain type: TEXT ISO strings → Date, null
// school_name/school_id → undefined; `visible` is already a boolean (Drizzle's
// `mode: "boolean"` surfaces 0/1 as boolean).
export function rowToCalendar(row: UserCalendarRow): UserCalendar {
  return {
    id: row.id,
    token: row.token,
    name: row.name,
    schoolName: nullToUndef(row.schoolName),
    schoolId: nullToUndef(row.schoolId),
    lastUpdatedAt: isoToDate(row.lastUpdatedAt),
    createdAt: isoToDate(row.createdAt),
    visible: row.visible,
    ...(row.awaitingClasses && { awaitingClasses: true }),
    ...(row.subscriptionId && { subscriptionId: row.subscriptionId }),
    ...(row.unavailableSince && {
      unavailableSince: isoToDate(row.unavailableSince),
    }),
  }
}

/** What the server says of a calendar: all of it, except what only this phone knows. */
export function calendarOnServer({
  visible: _visible,
  awaitingClasses: _awaitingClasses,
  unavailableSince: _unavailableSince,
  subscriptionId: _subscriptionId,
  ...calendar
}: UserCalendar): CalendarOnServer {
  return {
    ...calendar,
    schoolName: undefToNull(calendar.schoolName),
    schoolId: undefToNull(calendar.schoolId),
    lastUpdatedAt: dateToIso(calendar.lastUpdatedAt),
    createdAt: dateToIso(calendar.createdAt),
  }
}

// Map the server CalendarForPublic DTO → the domain type, mirroring the Flutter
// UserCalendar.fromCalendarForPublic. The DTO mirrors the wire format one-to-one,
// so this is a field copy: DTO `schoolName: string | null` → undefined, ISO date
// strings → Date, `schoolId?` carried, `visible` defaulting to true (a
// client-only field, not on the DTO).
export function fromCalendarForPublic(dto: CalendarForPublic): UserCalendar {
  return {
    id: dto.id,
    token: dto.token,
    name: dto.name,
    schoolName: nullToUndef(dto.schoolName),
    schoolId: nullToUndef(dto.schoolId),
    lastUpdatedAt: isoToDate(dto.lastUpdatedAt),
    createdAt: isoToDate(dto.createdAt),
    visible: true,
  }
}
