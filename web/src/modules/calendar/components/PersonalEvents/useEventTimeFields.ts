import type { EventTime } from "@timecalendar/client-core/events"
import { useState } from "react"
import type { DateTimeText } from "./dateTimeText"
import {
  fieldsOf,
  hasEndDate,
  isWhole,
  withEndDateToggled,
  withEndText,
  withStartText,
  type EventTimeFields,
} from "./eventTimeFields"

/** What the fields of a start and an end show, and what the form gets of it. */
export function useEventTimeFields(
  initial: EventTime,
  onChange: (time: EventTime) => void,
) {
  const [fields, setFields] = useState(() => fieldsOf(initial))
  const change = (next: EventTimeFields) => {
    setFields(next)
    onChange({ startsAt: next.start.value, endsAt: next.end.value })
  }
  return {
    start: fields.start.text,
    end: fields.end.text,
    hasEndDate: hasEndDate(fields),
    isWhole: isWhole(fields.start) && isWhole(fields.end),
    changeStart: (part: Partial<DateTimeText>) =>
      change(withStartText(fields, part)),
    changeEnd: (part: Partial<DateTimeText>) =>
      change(withEndText(fields, part)),
    toggleEndDate: () => change(withEndDateToggled(fields)),
  }
}
