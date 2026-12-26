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
  /**
   * The event whose duration the end keeps when the start changes. A browser reads
   * the "1" of "18" as an hour too, so what is typed in the start never changes it:
   * it is measured once a field is left. Null when the end has nothing to keep.
   */
  from: (EventTime & { isEndDateAsked: boolean }) | null
  /** Before the second date was opened or closed. Lost once a time changes. */
  beforeToggle: Pick<EventTimeFields, "end" | "isEndDateAsked" | "from"> | null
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

export const fieldsOf = ({ startsAt, endsAt }: EventTime): EventTimeFields =>
  measured({
    start: momentAt(startsAt),
    end: momentAt(endsAt),
    day: toDateTimeText(startsAt).date,
    isEndDateAsked: false,
    from: null,
    beforeToggle: null,
  })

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

export const withEndText = (
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields =>
  measured({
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
  const { end, day, isEndDateAsked, from, beforeToggle } = fields
  if (beforeToggle) return { ...fields, ...beforeToggle, beforeToggle: null }
  const opens = !hasEndDate(fields)
  return measured({
    ...fields,
    end: typed(end, { date: opens ? dayAfter(day) : day }),
    isEndDateAsked: opens,
    beforeToggle: { end, isEndDateAsked, from },
  })
}
