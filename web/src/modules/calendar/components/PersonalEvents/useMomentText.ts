import { useState } from "react"
import {
  fromDateTimeText,
  toDateTimeText,
  type DateTimeText,
} from "./dateTimeText"

/**
 * What a date field and a time field show for one moment, with what is half
 * typed: an invalid date has no text of its own.
 */
export function useMomentText(value: Date, onChange: (value: Date) => void) {
  const [initial] = useState(value)
  // What an incomplete pair shows.
  const [draft, setDraft] = useState<DateTimeText | null>(null)
  const isComplete = !Number.isNaN(value.getTime())
  const text = isComplete || !draft ? toDateTimeText(value) : draft

  const change = (part: Partial<DateTimeText>) => {
    const next = { ...text, ...part }
    const shown = toDateTimeText(initial)
    setDraft(next)
    // In October an hour comes twice: the same text is the same moment.
    onChange(
      next.date === shown.date && next.time === shown.time
        ? initial
        : fromDateTimeText(next),
    )
  }
  return { text, isComplete, change }
}
