import Box from "@mui/material/Box"
import FormHelperText from "@mui/material/FormHelperText"
import { useId, useState, type Ref } from "react"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"
import {
  fromDateTimeText,
  toDateTimeText,
  type DateTimeText,
} from "./dateTimeText"

export type DateTimeFieldUIProps = {
  dateLabel: string
  timeLabel: string
  /** An invalid date while the fields are incomplete. */
  value: Date
  onChange: (value: Date) => void
  error?: string | undefined
  /** The date field, for the form to focus. */
  inputRef?: Ref<HTMLInputElement>
}

/** A moment, as the browser's own date and time fields. */
export function DateTimeFieldUI({
  dateLabel,
  timeLabel,
  value,
  onChange,
  error,
  inputRef,
}: DateTimeFieldUIProps) {
  const errorId = useId()
  const [initial] = useState(value)
  // What an incomplete pair shows, as an invalid date has no text.
  const [draft, setDraft] = useState<DateTimeText | null>(null)
  const valid = !Number.isNaN(value.getTime())
  const text = valid || !draft ? toDateTimeText(value) : draft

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

  const field = {
    size: "small",
    error: error !== undefined,
  } as const
  const described = error === undefined ? undefined : errorId
  return (
    <Box>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)",
          gap: 3,
        }}
      >
        <CalendarTextFieldUI
          {...field}
          type="date"
          label={dateLabel}
          value={text.date}
          onChange={(event) => change({ date: event.target.value })}
          inputRef={inputRef}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: {
              required: true,
              max: "9999-12-31",
              "aria-describedby": described,
            },
          }}
        />
        <CalendarTextFieldUI
          {...field}
          type="time"
          label={timeLabel}
          value={text.time}
          onChange={(event) => change({ time: event.target.value })}
          slotProps={{
            inputLabel: { shrink: true },
            htmlInput: { required: true, "aria-describedby": described },
          }}
        />
      </Box>
      {error !== undefined && (
        <FormHelperText id={errorId} error>
          {error}
        </FormHelperText>
      )}
    </Box>
  )
}
