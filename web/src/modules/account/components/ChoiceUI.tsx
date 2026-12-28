import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { AppButton, type AppButtonProps } from "@timecalendar/design/components"

export type ChoiceUIProps = AppButtonProps & {
  /** What the button does to the data. */
  hint: string
}

/** A button, and what it does written under it. */
export function ChoiceUI({ hint, ...button }: ChoiceUIProps) {
  const hintId = useId()
  return (
    <Box>
      <AppButton fullWidth aria-describedby={hintId} {...button} />
      <Typography
        id={hintId}
        variant="body2"
        sx={{ color: "text.secondary", mt: 1, textAlign: "center" }}
      >
        {hint}
      </Typography>
    </Box>
  )
}
