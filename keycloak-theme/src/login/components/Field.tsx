import FormControl from "@mui/material/FormControl"
import FormHelperText from "@mui/material/FormHelperText"
import OutlinedInput from "@mui/material/OutlinedInput"
import Typography from "@mui/material/Typography"
import type { InputHTMLAttributes, ReactNode } from "react"

export type FieldProps = {
  id: string
  name: string
  label: string
  hint?: string
  error?: string
  /** An error written elsewhere on the page that is about this field too. */
  errorId?: string
  type?: "email" | "password" | "text"
  autoComplete: string
  defaultValue?: string
  autoFocus?: boolean
  endAdornment?: ReactNode
}

const typing: InputHTMLAttributes<HTMLInputElement> = {
  autoCapitalize: "none",
  autoCorrect: "off",
  spellCheck: false,
}

export const Field = ({
  id,
  name,
  label,
  hint,
  error,
  errorId,
  type = "text",
  autoComplete,
  defaultValue,
  autoFocus,
  endAdornment,
}: FieldProps) => {
  const describedBy = [
    error && `${id}-error`,
    errorId,
    hint && `${id}-hint`,
  ].filter(Boolean)
  const invalid = Boolean(error ?? errorId)
  return (
    <FormControl fullWidth error={invalid}>
      <Typography
        component="label"
        variant="label"
        htmlFor={id}
        sx={{ mb: 1.5 }}
      >
        {label}
      </Typography>
      <OutlinedInput
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        endAdornment={endAdornment}
        inputProps={{
          ...typing,
          "aria-required": true,
          "aria-invalid": invalid || undefined,
          "aria-describedby": describedBy.join(" ") || undefined,
        }}
        sx={{ minHeight: 48 }}
      />
      {error && (
        <FormHelperText id={`${id}-error`} sx={{ mx: 0, typography: "body2" }}>
          {error}
        </FormHelperText>
      )}
      {hint && (
        <FormHelperText
          id={`${id}-hint`}
          error={false}
          sx={{ mx: 0, typography: "body2", color: "fg.muted" }}
        >
          {hint}
        </FormHelperText>
      )}
    </FormControl>
  )
}
