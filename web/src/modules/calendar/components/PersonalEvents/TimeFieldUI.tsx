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
  sx: Exclude<SxProps<Theme>, readonly unknown[]>
}

/**
 * The time field of the browser, whose own clock can have "PM" in any language.
 * It alone knows how wide its text is, so nothing cuts it.
 */
export function TimeFieldUI({
  "aria-label": name,
  "aria-describedby": describedBy,
  onChange,
  sx,
  ...field
}: TimeFieldUIProps) {
  return (
    <CalendarTextFieldUI
      {...field}
      type="time"
      size="small"
      sx={[
        { minWidth: "max-content", "& input": { width: "auto", flexGrow: 1 } },
        sx,
      ]}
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
