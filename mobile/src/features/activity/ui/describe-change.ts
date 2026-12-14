import type { ActivityLog } from "@/features/activity/data"
import { dayKey } from "@/features/calendar/data/day-key"

type CalendarLogEvent = ActivityLog["change"]["newItems"][number]

export type ChangedField = "time" | "location" | "title"

export interface ChangedDifference {
  field: ChangedField
  from: string
  to: string
}

export type ActivityChangeSubtype =
  | "location"
  | "locationAdded"
  | "locationRemoved"
  | "time"
  | "title"
  | "timeAndLocation"
  | "titleAndTime"
  | "titleAndLocation"
  | "multiple"
  | "changed"

type TimeFormatter = (start: Date, end: Date) => string

export function parseRange(event: CalendarLogEvent): [Date, Date] | null {
  const start = new Date(event.startsAt)
  const end = new Date(event.endsAt)
  return Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())
    ? null
    : [start, end]
}

function defaultTimeFormatter(start: Date, end: Date): string {
  return `${start.toISOString()} – ${end.toISOString()}`
}

export function describeChangedItem(
  previous: CalendarLogEvent,
  next: CalendarLogEvent,
  formatTime: TimeFormatter = defaultTimeFormatter,
): ChangedDifference[] {
  const differences: ChangedDifference[] = []
  if (previous.startsAt !== next.startsAt || previous.endsAt !== next.endsAt) {
    const previousRange = parseRange(previous)
    const nextRange = parseRange(next)
    if (previousRange !== null && nextRange !== null) {
      differences.push({
        field: "time",
        from: formatTime(...previousRange),
        to: formatTime(...nextRange),
      })
    }
  }
  const prevLocation = (previous.location ?? "").trim()
  const nextLocation = (next.location ?? "").trim()
  if (prevLocation !== nextLocation) {
    differences.push({
      field: "location",
      from: prevLocation,
      to: nextLocation,
    })
  }
  if (previous.title !== next.title) {
    differences.push({
      field: "title",
      from: previous.title,
      to: next.title,
    })
  }
  return differences
}

/** Maps a diff list to a semantic subtype for the row header icon and verb. */
export function classifyChangedItem(
  differences: readonly ChangedDifference[],
): ActivityChangeSubtype {
  if (differences.length === 0) return "changed"
  if (differences.length >= 3) return "multiple"

  if (differences.length === 1) {
    const [only] = differences
    if (only === undefined) return "changed"
    if (only.field === "location") {
      if (only.from.length === 0) return "locationAdded"
      if (only.to.length === 0) return "locationRemoved"
      return "location"
    }
    return only.field
  }

  const fields = new Set(differences.map((d) => d.field))
  if (fields.has("time") && fields.has("location")) return "timeAndLocation"
  if (fields.has("title") && fields.has("time")) return "titleAndTime"
  if (fields.has("title") && fields.has("location")) return "titleAndLocation"
  return "multiple"
}

/** True when both previous and next timed occurrences stay within one civil day. */
export function isSameDayTimeChange(
  previous: CalendarLogEvent,
  next: CalendarLogEvent,
  zone: string,
): boolean {
  const prevRange = parseRange(previous)
  const nextRange = parseRange(next)
  if (prevRange === null || nextRange === null) return false
  const day = dayKey(prevRange[0], zone)
  return (
    dayKey(prevRange[1], zone) === day &&
    dayKey(nextRange[0], zone) === day &&
    dayKey(nextRange[1], zone) === day
  )
}
