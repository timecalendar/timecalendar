import {
  daysBetween,
  type EventTime,
  type FormHours,
  hoursOf,
  onDayOf,
  replacedDayAfter,
  type TypedDays,
  withEventMoved,
  withHoursNow,
  withHoursTyped,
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
  /** The one that was asked for: a day when the clocks skip it shows another. */
  hour: string
  /** An invalid date while the fields are incomplete. */
  value: Date
  /**
   * The last one that nobody typed. In October an hour comes twice: only this
   * tells which of the two its text is.
   */
  known: Date
}

/** The fields of the start and the end of an event, as the form shows them. */
export type EventTimeFields = TypedDays &
  FormHours & {
    start: Moment
    end: Moment
    /** The day of the start, or the last one it had while its date is half typed. */
    day: string
    /** The student asked for the date of the end, or typed in it. */
    isEndDateAsked: boolean
    /** The days from the start to the end of the event. */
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

export const isWhole = ({ value }: Pick<Moment, "value">) =>
  !Number.isNaN(value.getTime())

function momentAt(value: Date): Moment {
  const text = toDateTimeText(value)
  return { text, hour: text.time, value, known: value }
}

/** A moment after a change of its fields. What is half typed stays in them. */
function typed(
  { text, hour, known }: Moment,
  part: Partial<DateTimeText>,
): Moment {
  const next = { date: text.date, time: hour, ...part }
  const { date, time } = toDateTimeText(known)
  const isKnown = next.date === date && next.time === time
  const value = isKnown ? known : fromDateTimeText(next)
  return {
    text: Number.isNaN(value.getTime()) ? next : toDateTimeText(value),
    hour: next.time,
    value,
    known,
  }
}

/** These were typed on the day of the start, and are asked for on the one of `first`. */
function withAsked(
  names: readonly (keyof EventTime)[],
  fields: EventTimeFields,
): EventTimeFields {
  const { start, end, day } = fields
  const typed: Partial<EventTime> = {}
  for (const name of names) {
    const moment = name === "startsAt" ? start : end
    if (isWhole(moment)) typed[name] = moment.value
  }
  return withHoursTyped(fields, typed, noonOf(day), browserClock)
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

export const fieldsOf = (first: EventTime): EventTimeFields => {
  const [start, end] = [momentAt(first.startsAt), momentAt(first.endsAt)]
  const day = start.text.date
  return measured({
    ...hoursOf(first),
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
    return withAsked(["startsAt", "endsAt"], {
      ...next,
      end: momentAt(withStart(from, start.value).endsAt),
      isEndDateAsked: from.isEndDateAsked,
    })
  const isShown = hasEndDate(fields)
  const changed = {
    ...next,
    end: isShown ? fields.end : typed(fields.end, { date: day }),
    // It stays on screen when the start comes to its day.
    isEndDateAsked: isShown,
  }
  if (isWhole(start)) return withAsked(["startsAt"], changed)
  // An hour is typed also while the day is missing: it waits on the last one.
  const { value: startsAt } = typed(start, { date: day })
  if (part.time === undefined || !isWhole({ value: startsAt })) return changed
  const asked = from ? withStart(from, startsAt) : { startsAt }
  return withHoursTyped(changed, asked, noonOf(day), browserClock)
}

/** The student typed in the date of the start, while the event is on this day. */
export function withDayTyped(
  fields: EventTimeFields,
  date: string,
  eventDay: string,
): EventTimeFields {
  // The hours stay as they were asked for. Only an end whose day was typed moves for good.
  const { asked, isStartTyped } = fields
  const next = { ...withStartText(fields, { date }), asked, isStartTyped }
  return {
    ...(fields.isEndDayTyped ? withAsked(["endsAt"], next) : next),
    replacedDay: replacedDayAfter(fields.replacedDay, date, eventDay),
  }
}

/** The event is on this day now. What nobody typed goes there with its hours. */
function withDayMoved(
  fields: EventTimeFields,
  eventDay: string,
): EventTimeFields {
  const { asked, start, end, day, from, isEndDayTyped } = fields
  if (fields.replacedDay !== null || eventDay === day) return fields
  const time = withEventMoved(asked, fields, noonOf(eventDay), browserClock)
  const date = daysAfter(end.text.date, daysBetween(day, eventDay))
  const next = {
    ...fields,
    day: eventDay,
    start: isWhole(start)
      ? momentAt(time.startsAt)
      : typed(start, { date: eventDay }),
    from: from && { ...from, ...time },
    beforeToggle: null,
  }
  if (isWhole(end)) next.end = momentAt(time.endsAt)
  else if (!isEndDayTyped) next.end = typed(end, { date })
  return isEndDayTyped ? measured(next) : next
}

/** The event has this time now. What nobody typed is as the event has it. */
export function withTimeNow(
  fields: EventTimeFields,
  now: EventTime,
): EventTimeFields {
  const [nowStart, nowEnd] = [
    toDateTimeText(now.startsAt),
    toDateTimeText(now.endsAt),
  ]
  const next = withHoursNow(fields, now, browserClock)
  if (next === fields) return withDayMoved(fields, nowStart.date)
  const { start, end, isStartTyped, isEndTyped, isEndDayTyped } = fields
  const isMoved = fields.replacedDay === null
  const day = isMoved ? nowStart.date : fields.day
  const nights = daysBetween(nowStart.date, nowEnd.date)
  const there = onDayOf(now, noonOf(day), browserClock)
  const isEndKept = isEndTyped || isEndDayTyped

  if (!isWhole(start))
    next.start = typed(start, {
      ...(isMoved && { date: day }),
      ...(!isStartTyped && start.hour !== "" && { time: nowStart.time }),
    })
  else if (!isStartTyped) next.start = momentAt(there.startsAt)
  else if (isMoved) next.start = momentAt(next.asked.startsAt)

  if (!isWhole(end))
    next.end = isEndDayTyped
      ? end
      : typed(end, { date: daysAfter(day, nights) })
  else if (!isEndKept) {
    const { value } = next.start
    const isAsItIs = !isWhole(next.start) || (isMoved && !isStartTyped)
    next.end = momentAt(isAsItIs ? there.endsAt : withStart(now, value).endsAt)
  } else if (isMoved) next.end = momentAt(next.asked.endsAt)

  const shown = { ...next, day, nights, beforeToggle: null }
  if (isWhole(next.start)) return measured(shown)
  if (!isEndKept) return { ...shown, from: { ...now, isEndDateAsked: false } }
  // Its hour followed while its day is missing: the end that was typed stays where it is.
  // Typed since then, it has no duration to keep.
  const onDay = typed(next.start, { date: day })
  const isFollowed = fields.from !== null && !isStartTyped && isWhole(onDay)
  const { from } = isFollowed ? measured({ ...shown, start: onDay }) : fields
  return { ...shown, from }
}

export const withEndText = (
  fields: EventTimeFields,
  part: Partial<DateTimeText>,
): EventTimeFields =>
  withAsked(
    ["endsAt"],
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
    }),
  )

/**
 * Opens or closes the second date: the end is the day after the start, or the
 * same day. A second press gives back exactly what was there.
 */
export function withEndDateToggled(fields: EventTimeFields): EventTimeFields {
  const { end, day, isEndDateAsked, isEndDayTyped, from, beforeToggle } = fields
  if (beforeToggle)
    return withAsked(["endsAt"], {
      ...fields,
      ...beforeToggle,
      beforeToggle: null,
    })
  const opens = !hasEndDate(fields)
  return withAsked(
    ["endsAt"],
    measured({
      ...fields,
      end: typed(end, { date: opens ? daysAfter(day, 1) : day }),
      isEndDateAsked: opens,
      isEndDayTyped: false,
      beforeToggle: { end, isEndDateAsked, isEndDayTyped, from },
    }),
  )
}
