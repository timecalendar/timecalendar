import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId, type ReactNode } from "react"

export type TaskSectionUIProps = {
  title: string
  hint?: string
  children: ReactNode
}

/** A titled part of the page of the tasks. */
export function TaskSectionUI({ title, hint, children }: TaskSectionUIProps) {
  const titleId = useId()
  return (
    <Box component="section" aria-labelledby={titleId}>
      <Typography id={titleId} component="h3" variant="subtitle2">
        {title}
      </Typography>
      {hint && (
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {hint}
        </Typography>
      )}
      <Stack spacing={3} sx={{ mt: 2 }}>
        {children}
      </Stack>
    </Box>
  )
}
