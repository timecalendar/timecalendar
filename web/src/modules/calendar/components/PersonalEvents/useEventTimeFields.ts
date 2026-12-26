import type { EventTime } from "@timecalendar/client-core/events"
import { useLayoutEffect, useRef, useState } from "react"
import { type DateTimeText, noonOf, toDateTimeText } from "./dateTimeText"
import {
  fieldsOf,
  hasEndDate,
  isWhole,
  withDayMoved,
  withDayTyped,
  withEndDateToggled,
  withEndText,
  withFieldLeft,
  withStartText,
  type EventTimeFields,
} from "./eventTimeFields"

export type ChangeTime = (
  time: EventTime,
  /** The day of the event that the student typed another one over. */
  replacedDay: Date | null,
) => void

/** What the fields of a start and an end show, and what the form gets of it. */
export function useEventTimeFields(
  initial: EventTime,
  day: Date,
  onChange: ChangeTime,
) {
  // As the student left them: a day where the event only passes leaves nothing in them.
  const [left, setLeft] = useState(() => fieldsOf(initial))
  const { date: eventDay } = toDateTimeText(day)
  const fields = withDayMoved(left, eventDay)
  const send = ({ start, end, replacedDay }: EventTimeFields) =>
    onChange(
      { startsAt: start.value, endsAt: end.value },
      replacedDay === null ? null : noonOf(replacedDay),
    )
  const change = (next: EventTimeFields) => {
    setLeft(next)
    send(next)
  }

  const sentOn = useRef(eventDay)
  useLayoutEffect(() => {
    if (sentOn.current === eventDay) return
    sentOn.current = eventDay
    send(fields)
  })

  return {
    start: fields.start.text,
    end: fields.end.text,
    hasEndDate: hasEndDate(fields),
    /** The day of the start is all that the end can miss. */
    isWholeInOneDay: isWhole(fields.start) && fields.end.text.time !== "",
    changeStartDate: (date: string) =>
      change(withDayTyped(fields, date, eventDay)),
    changeStartTime: (time: string) => change(withStartText(fields, { time })),
    changeEnd: (part: Partial<DateTimeText>) =>
      change(withEndText(fields, part)),
    leaveField: () => setLeft(withFieldLeft),
    toggleEndDate: () => change(withEndDateToggled(fields)),
  }
}
