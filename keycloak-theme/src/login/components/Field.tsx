import Box from "@mui/material/Box"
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
  /** On the line of the label, but after the field for the keyboard. */
  link?: ReactNode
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
  link,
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
        sx={{ mb: 1.5, wordSpacing: "0.08em" }}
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
        sx={{ minHeight: 48, "& input": { py: 3 } }}
      />
      {link && (
        <Box sx={{ position: "absolute", top: -14, right: 0 }}>{link}</Box>
      )}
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
