import { withStart, type EventTime } from "@timecalendar/client-core/events"
import {
  dayAfter,
  fromDateTimeText,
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
export type EventTimeFields = {
  start: Moment
  end: Moment
  /** The last whole start. The end follows it, not a start that is half typed. */
  lastStart: Date
  /** The student asked for the date of the end, or typed in it. */
  isEndDateAsked: boolean
  /** Before the second date was opened or closed. Lost once a time changes. */
  beforeToggle: Pick<EventTimeFields, "end" | "isEndDateAsked"> | null
}

export const isWhole = ({ value }: Moment) => !Number.isNaN(value.getTime())
const dateOf = (value: Date) => toDateTimeText(value).date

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

export const fieldsOf = ({ startsAt, endsAt }: EventTime): EventTimeFields => ({
  start: momentAt(startsAt),
  end: momentAt(endsAt),
  lastStart: startsAt,
  isEndDateAsked: false,
  beforeToggle: null,
})

/** The form shows the date of the end when that is not the one of the start. */
export const hasEndDate = ({
  end,
  lastStart,
  isEndDateAsked,
}: EventTimeFields) => isEndDateAsked || end.text.date !== dateOf(lastStart)

/**
 * The end that goes with a new start: the event keeps its duration. An end that
 * is wrong or incomplete has none to keep. On the day of the start it follows to
 * the new day, as the form shows one date for both.
 */
function endAfterStart({ end, lastStart }: EventTimeFields, startsAt: Date) {
  if (end.value > lastStart)
    return momentAt(
      withStart({ startsAt: lastStart, endsAt: end.value }, startsAt).endsAt,
    )
  return end.text.date === dateOf(lastStart)
    ? typed(end, { date: dateOf(startsAt) })
    : end
}

export function withStartText(
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields {
  const start = typed(fields.start, part)
  const isMoved =
    isWhole(start) && start.value.getTime() !== fields.lastStart.getTime()
  if (!isMoved) return { ...fields, start }
  return {
    ...fields,
    start,
    end: endAfterStart(fields, start.value),
    lastStart: start.value,
    beforeToggle: null,
  }
}

export const withEndText = (
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields => ({
  ...fields,
  end: typed(fields.end, part),
  // It stays under the hand that types the day of the start in it.
  isEndDateAsked: fields.isEndDateAsked || part.date !== undefined,
  beforeToggle: null,
})

/**
 * Opens or closes the second date: the end is the day after the start, or the
 * same day. A second press gives back exactly what was there.
 */
export function withEndDateToggled(fields: EventTimeFields): EventTimeFields {
  const { end, lastStart, isEndDateAsked, beforeToggle } = fields
  if (beforeToggle) return { ...fields, ...beforeToggle, beforeToggle: null }
  const opens = !hasEndDate(fields)
  const day = dateOf(lastStart)
  return {
    ...fields,
    end: typed(end, { date: opens ? dayAfter(day) : day }),
    isEndDateAsked: opens,
    beforeToggle: { end, isEndDateAsked },
  }
}
