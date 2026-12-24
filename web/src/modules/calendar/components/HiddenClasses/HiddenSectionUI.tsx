import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId, type ReactNode } from "react"

export type HiddenSectionUIProps = {
  title: string
  hint?: string
  /** Rows, each a list item. */
  children: ReactNode
}

/** A titled list of hidden classes. */
export function HiddenSectionUI({
  title,
  hint,
  children,
}: HiddenSectionUIProps) {
  const titleId = useId()
  return (
    <Box component="section">
      <Typography id={titleId} component="h3" variant="subtitle2">
        {title}
      </Typography>
      {hint && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {hint}
        </Typography>
      )}
      <Stack
        component="ul"
        aria-labelledby={titleId}
        spacing={1.5}
        sx={{ listStyle: "none", m: 0, mt: 2, p: 0 }}
      >
        {children}
      </Stack>
    </Box>
  )
}
