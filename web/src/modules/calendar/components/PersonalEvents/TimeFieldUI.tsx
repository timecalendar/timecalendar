import type { SxProps, Theme } from "@mui/material/styles"
import type { Ref } from "react"
import { CalendarTextFieldUI } from "../CalendarTextFieldUI"

export type TimeFieldUIProps = {
  label: string
  /** Its whole name, where the label is short: "Heure de début" for "Début". */
  "aria-label": string
  "aria-describedby": string | undefined
  /** "18:30", or empty while it is incomplete. */
  value: string
  onChange: (value: string) => void
  error: boolean
  inputRef?: Ref<HTMLInputElement> | undefined
  /** Of the field in its row. */
  sx: SxProps<Theme>
}

/** The time field of the browser. */
export function TimeFieldUI({
  "aria-label": name,
  "aria-describedby": describedBy,
  onChange,
  ...field
}: TimeFieldUIProps) {
  return (
    <CalendarTextFieldUI
      {...field}
      type="time"
      size="small"
      onChange={(event) => onChange(event.target.value)}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: {
          required: true,
          "aria-label": name,
          "aria-describedby": describedBy,
        },
      }}
    />
  )
}
