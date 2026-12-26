import { type EventTime, timeTypedOver } from "@timecalendar/client-core/events"
import { useLayoutEffect, useRef, useState } from "react"
import { browserClock } from "../../business/dateHelpers"
import { type DateTimeText, toDateTimeText } from "./dateTimeText"
import {
  fieldsOf,
  hasEndDate,
  isWhole,
  withDayTyped,
  withEndDateToggled,
  withEndText,
  withFieldLeft,
  withStartText,
  withTimeNow,
  type EventTimeFields,
} from "./eventTimeFields"

export type ChangeTime = (
  time: EventTime,
  /** The one of the event, on the day that the student typed another one over. */
  opened: EventTime,
) => void

/** What the fields show of the time that an event has now, and what the form gets of it. */
export function useEventTimeFields(now: EventTime, onChange: ChangeTime) {
  // As the student left them: a time that the event only has for a while leaves nothing.
  const [left, setLeft] = useState(() => fieldsOf(now))
  const { date: eventDay } = toDateTimeText(now.startsAt)
  const fields = withTimeNow(left, now)
  const send = (next: EventTimeFields) =>
    onChange(
      { startsAt: next.start.value, endsAt: next.end.value },
      timeTypedOver(next, now, browserClock),
    )
  const change = (next: EventTimeFields) => {
    setLeft(next)
    send(next)
  }

  const time = `${now.startsAt.getTime()} ${now.endsAt.getTime()}`
  const sentFor = useRef(time)
  useLayoutEffect(() => {
    if (sentFor.current === time) return
    sentFor.current = time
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
