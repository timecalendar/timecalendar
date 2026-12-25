import type {
  AnyRecord,
  Contents,
  Fields,
  LocalRecord,
  QueueRow,
  RecordRef,
} from "../contract"
import { findDatesOfSeries } from "../comparison/families"
import { isDeleting } from "./rows"

// What the engine reads inside the fields of an item.

/** The event a task belongs to, null for a class or for another kind. */
export function getOwnerEvent(fields: Fields): string | null {
  const { owner } = fields
  if (typeof owner !== "object" || owner === null) return null
  const event = (owner as Fields).personalEvent
  return typeof event === "string" ? event : null
}

/** Its event is deleted here, which deletes it too, and the account will know. */
export function isEventDeletedHere(
  queue: readonly QueueRow[],
  { fields = {} }: Pick<AnyRecord, "fields">,
): boolean {
  const event = getOwnerEvent(fields)
  return (
    event !== null &&
    queue.some(
      (row) =>
        row.kind === "personalEvent" && row.record === event && isDeleting(row),
    )
  )
}

const asText = (value: Fields[string] | undefined) =>
  typeof value === "string" && value !== "" ? value : null

/** What the student calls it. Empty when nothing names it. */
export function getName({ kind }: Pick<RecordRef, "kind">, fields: Fields) {
  switch (kind) {
    case "calendar":
      return asText(fields.name) ?? ""
    case "task":
      return asText(fields.text) ?? ""
    case "classMark": {
      const { class: copy } = fields
      return typeof copy === "object" && copy !== null
        ? (asText((copy as Fields).title) ?? "")
        : ""
    }
    default:
      return asText(fields.title) ?? asText(fields.rawTitle) ?? ""
  }
}

export function getContents(records: readonly LocalRecord[]): Contents {
  const of = (kind: string) => records.filter((record) => record.kind === kind)
  const isSet = (value: Fields[string] | undefined) =>
    value !== undefined && value !== null
  // A series is one event, whatever the dates that were changed.
  const dates = findDatesOfSeries(records)
  return {
    calendars: of("calendar")
      .sort((a, b) =>
        (a.calendar?.createdAt ?? "") < (b.calendar?.createdAt ?? "") ? -1 : 1,
      )
      .map((calendar) => getName(calendar, calendar.fields)),
    personalEvents: of("personalEvent").filter(
      ({ record }) => !dates.has(record),
    ).length,
    tasks: of("task").length,
    subjects: of("subject").filter(({ fields }) =>
      Object.entries(fields).some(
        ([name, value]) => name !== "rawTitle" && isSet(value),
      ),
    ).length,
    classMarks: of("classMark").length,
  }
}
