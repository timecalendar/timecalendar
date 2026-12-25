import TextField, { type TextFieldProps } from "@mui/material/TextField"

/**
 * The text field of the calendar. The browser keeps nothing that is typed in it:
 * on a shared computer it would offer the names and notes of one student to the
 * next one.
 */
export function CalendarTextFieldUI(props: TextFieldProps) {
  return <TextField autoComplete="off" {...props} />
}
