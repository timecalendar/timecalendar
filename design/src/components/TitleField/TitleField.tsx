import Box from "@mui/material/Box"
import type { Theme } from "@mui/material/styles"
import TextField from "@mui/material/TextField"
import { useId, type ChangeEventHandler, type Ref } from "react"
import { EventColorBar } from "../EventColorBar/EventColorBar"

export type TitleFieldProps = {
  /** Read aloud, and shown while nothing is typed. */
  label: string
  value: string
  onChange: ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>
  /** The color of the thing, as a bar before its title. */
  color: string
  /** What is wrong, under the title. */
  error?: string | undefined
  name?: string
  onBlur?: () => void
  inputRef?: Ref<HTMLInputElement>
  required?: boolean
  autoFocus?: boolean
}

/** Only for screen readers. */
const unseen = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
} as const

/** Of the bar and of the space after it: the title starts where the fields do. */
const TITLE_START = "32px"

/** One line under the title, in ink with the focus, in red only for an error. */
const writtenLine = (theme: Theme) => {
  const { palette } = theme.vars ?? theme
  const corner = `${theme.design.radius.sm}px`
  return {
    pt: 1,
    pb: 1.5,
    borderRadius: `${corner} ${corner} 0 0`,
    transition: `background-color ${theme.design.motion.duration.fast}ms`,
    // Without a frame at rest, a quiet ground says that it can be written.
    "&:hover, &.Mui-focused": { backgroundColor: palette.bg.quiet },
    "&&:not(.Mui-error)::before": { borderBottomColor: palette.border.strong },
    "&&:not(.Mui-error):hover::before": {
      borderBottom: `1px solid ${palette.fg.subtle}`,
    },
    "&&:not(.Mui-error)::after": { borderBottomColor: palette.fg.default },
  }
}

const largeText = (theme: Theme) => ({
  ...theme.typography.h3,
  fontSize: "1.5rem",
  height: "auto",
  p: 0,
  // Of a long title that nobody types in.
  textOverflow: "ellipsis",
})

/**
 * The title of the thing that a form makes, typed at the size at which it is
 * read. It is the first line of the form, under the quiet title of its sheet.
 */
export const TitleField = ({
  label,
  color,
  error,
  required = false,
  ...field
}: TitleFieldProps) => {
  const id = useId()
  return (
    <div>
      <Box component="label" htmlFor={id} sx={unseen}>
        {label}
      </Box>
      <TextField
        {...field}
        id={id}
        variant="standard"
        hiddenLabel
        fullWidth
        placeholder={label}
        // On a shared computer the browser would offer it to the next student.
        autoComplete="off"
        error={error !== undefined}
        helperText={error}
        slotProps={{
          input: {
            startAdornment: (
              <Box sx={{ display: "flex", flexShrink: 0, mr: 3 }}>
                <EventColorBar color={color} height="1.75rem" />
              </Box>
            ),
            sx: writtenLine,
          },
          htmlInput: { required, sx: largeText },
          formHelperText: { sx: { ml: TITLE_START } },
        }}
      />
    </div>
  )
}
