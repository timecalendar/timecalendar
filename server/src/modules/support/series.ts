import { createHash } from "node:crypto"
import { formatInTimeZone } from "date-fns-tz"
import type { SyncItem } from "modules/sync/engine/sync-item"
import { dateMarkKind } from "modules/sync/kinds/date-mark.model"
import {
  personalEventKind,
  type PersonalEventTime,
} from "modules/sync/kinds/personal-event.model"
import type { DateOfSeries, Repeat } from "modules/sync/kinds/repeat.model"

/** What an event is in a series. */
export interface PlaceInSeries {
  /** The id of the first series. A device chose it: it is never printed. */
  family: string
  /** The day in the name of its date. Null for the first series, which names none. */
  day: string | null
  /** False for the event that replaces one date. */
  repeats: boolean
}

type Stored = Pick<SyncItem, "kind" | "recordId" | "fields">

const DAY = /^\d{4}-\d\d-\d\d$/
const isDay = (value: unknown): value is string =>
  typeof value === "string" && DAY.test(value)

/** A day is printed: only what looks like one is read as a date. */
const readDate = (value: unknown): DateOfSeries | null => {
  const { event, day } = (value ?? {}) as Partial<DateOfSeries>
  return typeof event === "string" && isDay(day) ? { event, day } : null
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

const dayInParis = (instant: unknown): string | null =>
  typeof instant === "string" && !Number.isNaN(Date.parse(instant))
    ? formatInTimeZone(new Date(instant), "Europe/Paris", "yyyy-MM-dd")
    : null

/**
 * The day that the student saw: the first one of a series or of its later part, and the
 * one where a changed date was last. After a move it is not the day of the name, which
 * stands in when this one cannot be read.
 */
export const shownDay = (item: Stored): string | null => {
  const place = placeInSeries(item)
  if (!place) return null
  const { repeat, time } = item.fields as {
    repeat?: Partial<Repeat> | null
    time?: Partial<PersonalEventTime> | null
  }
  const day = place.repeats ? repeat?.from : dayInParis(time?.startsAt)
  return isDay(day) ? day : place.day
}

/**
 * What the operator reads about an event of a series: days, and a name that is the
 * same for all the parts of one series. It is no reference, so it is shorter.
 */
export const describePlace = (accountId: string, item: Stored): string[] => {
  const place = placeInSeries(item)
  if (!place) return []
  const day = shownDay(item)
  const name = createHash("sha256")
    .update(`${accountId}\n${place.family}`)
    .digest("hex")
    .slice(0, 6)
  if (!place.repeats) return [`the date ${day} of series ${name}`]
  return [`${day ? `repeats from ${day}` : "repeats"}, series ${name}`]
}
