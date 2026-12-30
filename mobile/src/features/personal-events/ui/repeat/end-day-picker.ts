import type { Day } from "@timecalendar/client-core/events"
import { format } from "date-fns/format"

// The pickers of both systems speak in dates of the clock of the phone. An end is a day
// without a zone: it goes there and back at noon, which every clock has.

export function pickerDateOf(day: Day): Date {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number)
  return new Date(year, month - 1, date, 12)
}

/** Null when a dialog of Android closes without a day: it then gives no date, or 1970. */
export function dayOfPicker(picked: Date): Day | null {
  const time = picked.getTime()
  return Number.isFinite(time) && time !== 0
    ? format(picked, "yyyy-MM-dd")
    : null
}
