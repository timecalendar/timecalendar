import {
  daysBetween,
  type EventTime,
  onDayOf,
  replacedDayAfter,
  type TypedDays,
  withEventMoved,
  withStart,
} from "@timecalendar/client-core/events"
import { browserClock } from "../../business/dateHelpers"
import {
  dayOf,
  daysAfter,
  fromDateTimeText,
  noonOf,
  toDateTimeText,
  type DateTimeText,
} from "./dateTimeText"

/** What a date field and a time field show for one moment. */
type Moment = {
  text: DateTimeText
  /** An invalid date while the fields are incomplete. */
  value: Date
  /**
   * The last one that nobody typed. In October an hour comes twice: only this
   * tells which of the two its text is.
   */
  known: Date
}

/** The fields of the start and the end of an event, as the form shows them. */
export type EventTimeFields = TypedDays & {
  start: Moment
  end: Moment
  /** The day of the start, or the last one it had while its date is half typed. */
  day: string
  /** The student asked for the date of the end, or typed in it. */
  isEndDateAsked: boolean
  /** The days from the start to the end when the form opened. */
  nights: number
  /**
   * The event whose duration the end keeps when the start changes. A browser reads
   * the "1" of "18" as an hour too, so what is typed in the start never changes it:
   * it is measured once a field is left. Null when the end has nothing to keep.
   */
  from: (EventTime & { isEndDateAsked: boolean }) | null
  /** Before the second date was opened or closed. Lost once a time changes. */
  beforeToggle: Pick<
    EventTimeFields,
    "end" | "isEndDateAsked" | "isEndDayTyped" | "from"
  > | null
}

export const isWhole = ({ value }: Moment) => !Number.isNaN(value.getTime())

const momentAt = (value: Date): Moment => ({
  text: toDateTimeText(value),
  value,
  known: value,
})

/** A moment after a change of its fields. What is half typed stays in them. */
function typed({ text, known }: Moment, part: Partial<DateTimeText>): Moment {
  const next = { ...text, ...part }
  const { date, time } = toDateTimeText(known)
  const isKnown = next.date === date && next.time === time
  const moment = { value: isKnown ? known : fromDateTimeText(next), known }
  return {
    ...moment,
    text: Number.isNaN(moment.value.getTime())
      ? next
      : toDateTimeText(moment.value),
  }
}

/** The event on screen, for the next start. A wrong or incomplete end has none. */
const measured = (fields: EventTimeFields): EventTimeFields => {
  const [startsAt, endsAt] = [fields.start.value, fields.end.value]
  return {
    ...fields,
    from:
      endsAt > startsAt
        ? { startsAt, endsAt, isEndDateAsked: fields.isEndDateAsked }
        : null,
  }
}

export const fieldsOf = ({ startsAt, endsAt }: EventTime): EventTimeFields => {
  const [start, end] = [momentAt(startsAt), momentAt(endsAt)]
  const day = start.text.date
  return measured({
    start,
    end,
    day,
    replacedDay: null,
    isEndDateAsked: false,
    isEndDayTyped: false,
    nights: daysBetween(day, end.text.date),
    from: null,
    beforeToggle: null,
  })
}

/** A field was left: what it shows is what the student wants. */
export const withFieldLeft = (fields: EventTimeFields): EventTimeFields =>
  isWhole(fields.start) ? measured(fields) : fields

/** The form shows the date of the end when that is not the one of the start. */
export const hasEndDate = ({ end, day, isEndDateAsked }: EventTimeFields) =>
  isEndDateAsked || end.text.date !== day

/**
 * The event keeps its duration when its start changes. Without one to keep, the end
 * stays as it is on screen, on the day of the start when the form shows one date for
 * both.
 */
export function withStartText(
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields {
  const { from } = fields
  const start = typed(fields.start, part)
  const day = dayOf(start.text) ?? fields.day
  const next = { ...fields, start, day, beforeToggle: null }
  if (from && isWhole(start))
    return {
      ...next,
      end: momentAt(withStart(from, start.value).endsAt),
      isEndDateAsked: from.isEndDateAsked,
    }
  const isShown = hasEndDate(fields)
  return {
    ...next,
    end: isShown ? fields.end : typed(fields.end, { date: day }),
    // It stays on screen when the start comes to its day.
    isEndDateAsked: isShown,
  }
}

/** The student typed in the date of the start, while the event is on this day. */
export function withDayTyped(
  fields: EventTimeFields,
  date: string,
  eventDay: string,
): EventTimeFields {
  return {
    ...withStartText(fields, { date }),
    replacedDay: replacedDayAfter(fields.replacedDay, date, eventDay),
  }
}

/** The event is on this day now. What nobody typed goes there with its hours. */
export function withDayMoved(
  fields: EventTimeFields,
  eventDay: string,
): EventTimeFields {
  const { start, end, day, from, replacedDay, isEndDayTyped } = fields
  if (replacedDay !== null || eventDay === day) return fields
  const noon = noonOf(eventDay)
  const next = {
    ...fields,
    day: eventDay,
    from: from && onDayOf(from, noon, browserClock),
    beforeToggle: null,
  }
  if (isWhole(start) && isWhole(end)) {
    const time = { startsAt: start.value, endsAt: end.value }
    const moved = withEventMoved(time, fields, noon, browserClock)
    next.start = momentAt(moved.startsAt)
    next.end = momentAt(moved.endsAt)
  } else {
    const days = daysBetween(day, eventDay)
    next.start = typed(start, { date: eventDay })
    if (!isEndDayTyped)
      next.end = typed(end, { date: daysAfter(end.text.date, days) })
  }
  return isEndDayTyped ? measured(next) : next
}

export const withEndText = (
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields =>
  measured({
    ...fields,
    end: typed(fields.end, part),
    // It stays under the hand that types the day of the start in it.
    isEndDateAsked: fields.isEndDateAsked || part.date !== undefined,
    isEndDayTyped:
      part.date === undefined
        ? fields.isEndDayTyped
        : daysBetween(fields.day, part.date) !== fields.nights,
    beforeToggle: null,
  })

/**
 * Opens or closes the second date: the end is the day after the start, or the
 * same day. A second press gives back exactly what was there.
 */
export function withEndDateToggled(fields: EventTimeFields): EventTimeFields {
  const { end, day, isEndDateAsked, isEndDayTyped, from, beforeToggle } = fields
  if (beforeToggle) return { ...fields, ...beforeToggle, beforeToggle: null }
  const opens = !hasEndDate(fields)
  return measured({
    ...fields,
    end: typed(end, { date: opens ? daysAfter(day, 1) : day }),
    isEndDateAsked: opens,
    isEndDayTyped: false,
    beforeToggle: { end, isEndDateAsked, isEndDayTyped, from },
  })
}
