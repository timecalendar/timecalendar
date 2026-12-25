import { createHash } from "node:crypto"
import type { SyncItem } from "modules/sync/engine/sync-item"
import { dateMarkKind } from "modules/sync/kinds/date-mark.model"
import { personalEventKind } from "modules/sync/kinds/personal-event.model"
import type { DateOfSeries } from "modules/sync/kinds/repeat.model"

/** What an event is in a series. */
export interface PlaceInSeries {
  /** The id of the first series. A device chose it: it is never printed. */
  family: string
  /** Null for the first series, which starts on its own first day. */
  day: string | null
  /** False for the event that replaces one date. */
  repeats: boolean
}

type Stored = Pick<SyncItem, "kind" | "recordId" | "fields">

const DAY = /^\d{4}-\d\d-\d\d$/

/** A day is printed: only what looks like one is read as a date. */
const readDate = (value: unknown): DateOfSeries | null => {
  const { event, day } = (value ?? {}) as Partial<DateOfSeries>
  return typeof event === "string" && typeof day === "string" && DAY.test(day)
    ? { event, day }
    : null
}

/** Null for what is in no series. */
export const placeInSeries = ({
  kind,
  recordId,
  fields,
}: Stored): PlaceInSeries | null => {
  if (kind !== personalEventKind.kind) return null
  const repeats = Boolean(fields.repeat)
  const partOf = readDate(fields.partOf)
  if (partOf) return { family: partOf.event, day: partOf.day, repeats }
  return repeats ? { family: recordId, day: null, repeats } : null
}

/** The date that this event replaces. */
export const replacedDate = (item: Stored): DateOfSeries | null => {
  const place = placeInSeries(item)
  return place && !place.repeats && place.day !== null
    ? { event: place.family, day: place.day }
    : null
}

/** The date that this mark hides or shows. */
export const markedDate = ({ kind, fields }: Stored): DateOfSeries | null =>
  kind === dateMarkKind.kind ? readDate(fields.date) : null

export const nameOfDate = ({ event, day }: DateOfSeries) => `${day}\n${event}`

/**
 * What the operator reads about an event of a series: days, and a name that is the
 * same for all the parts of one series. It is no reference, so it is shorter.
 */
export const describePlace = (accountId: string, item: Stored): string[] => {
  const place = placeInSeries(item)
  if (!place) return []
  const { family, day, repeats } = place
  const name = createHash("sha256")
    .update(`${accountId}\n${family}`)
    .digest("hex")
    .slice(0, 6)
  if (!repeats) return [`the date ${day} of series ${name}`]
  return [`${day ? `repeats from ${day}` : "repeats"}, series ${name}`]
}
