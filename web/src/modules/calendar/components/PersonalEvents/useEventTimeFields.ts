import type { EventTime } from "@timecalendar/client-core/events"
import { useLayoutEffect, useRef, useState } from "react"
import { type DateTimeText, toDateTimeText } from "./dateTimeText"
import {
  fieldsOf,
  hasEndDate,
  isWhole,
  withEndDateToggled,
  withEndText,
  withFieldLeft,
  withStartText,
  type EventTimeFields,
} from "./eventTimeFields"

/** What the fields of a start and an end show, and what the form gets of it. */
export function useEventTimeFields(
  initial: EventTime,
  day: Date,
  onChange: (time: EventTime) => void,
) {
  const [fields, setFields] = useState(() => fieldsOf(initial))
  const change = (next: EventTimeFields) => {
    setFields(next)
    onChange({ startsAt: next.start.value, endsAt: next.end.value })
  }

  // The event went to another day, and the student had left the one before.
  const { date } = toDateTimeText(day)
  const known = useRef(date)
  useLayoutEffect(() => {
    if (known.current === date) return
    const isLeft = fields.start.text.date === known.current
    known.current = date
    if (isLeft) change(withStartText(fields, { date }))
  })

  return {
    start: fields.start.text,
    end: fields.end.text,
    hasEndDate: hasEndDate(fields),
    /** The day of the start is all that the end can miss. */
    isWholeInOneDay: isWhole(fields.start) && fields.end.text.time !== "",
    changeStart: (part: Partial<DateTimeText>) =>
      change(withStartText(fields, part)),
    changeEnd: (part: Partial<DateTimeText>) =>
      change(withEndText(fields, part)),
    leaveField: () => setFields(withFieldLeft),
    toggleEndDate: () => change(withEndDateToggled(fields)),
  }
}
