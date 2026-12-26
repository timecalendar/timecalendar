import { withStart, type EventTime } from "@timecalendar/client-core/events"
import {
  dayAfter,
  dayOf,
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
  /** The day of the start, or the last one it had while its date is half typed. */
  day: string
  /** The student asked for the date of the end, or typed in it. */
  isEndDateAsked: boolean
  /** The field of the start that is being typed. */
  typing: keyof DateTimeText | null
  /**
   * The event before that field was typed: the end follows from there. A browser
   * reads the "1" of "18" as an hour too, and the end must not follow that one.
   * Null when the end was set without a whole start: it stays as it was set.
   */
  from: (EventTime & { isEndDateAsked: boolean }) | null
  /** Before the second date was opened or closed. Lost once a time changes. */
  beforeToggle: Pick<
    EventTimeFields,
    "end" | "isEndDateAsked" | "typing" | "from"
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

export const fieldsOf = ({ startsAt, endsAt }: EventTime): EventTimeFields => ({
  start: momentAt(startsAt),
  end: momentAt(endsAt),
  day: toDateTimeText(startsAt).date,
  isEndDateAsked: false,
  typing: null,
  from: null,
  beforeToggle: null,
})

/** The form shows the date of the end when that is not the one of the start. */
export const hasEndDate = ({ end, day, isEndDateAsked }: EventTimeFields) =>
  isEndDateAsked || end.text.date !== day

/**
 * The event keeps its duration when its start moves. An end that is wrong or
 * incomplete has none to keep, and neither has one that was set while the start
 * was incomplete: it stays as it is on screen, on the day of the start when the
 * form shows one date for both.
 */
export function withStartText(
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields {
  const typing: EventTimeFields["typing"] =
    part.date === undefined ? "time" : "date"
  const from =
    isWhole(fields.start) && fields.typing !== typing
      ? {
          startsAt: fields.start.value,
          endsAt: fields.end.value,
          isEndDateAsked: fields.isEndDateAsked,
        }
      : fields.from
  const start = typed(fields.start, part)
  const day = dayOf(start.text) ?? fields.day
  const next = { ...fields, start, day, typing, from, beforeToggle: null }
  if (from && isWhole(start) && from.endsAt > from.startsAt)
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

/** The end as the student sets it: the start moves it from there. */
const withEndSet = (
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields => ({
  ...fields,
  end: typed(fields.end, part),
  typing: null,
  from: null,
})

export const withEndText = (
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields => ({
  ...withEndSet(fields, part),
  // It stays under the hand that types the day of the start in it.
  isEndDateAsked: fields.isEndDateAsked || part.date !== undefined,
  beforeToggle: null,
})

/**
 * Opens or closes the second date: the end is the day after the start, or the
 * same day. A second press gives back exactly what was there.
 */
export function withEndDateToggled(fields: EventTimeFields): EventTimeFields {
  const { end, day, isEndDateAsked, typing, from, beforeToggle } = fields
  if (beforeToggle) return { ...fields, ...beforeToggle, beforeToggle: null }
  const opens = !hasEndDate(fields)
  return {
    ...withEndSet(fields, { date: opens ? dayAfter(day) : day }),
    isEndDateAsked: opens,
    beforeToggle: { end, isEndDateAsked, typing, from },
  }
}
