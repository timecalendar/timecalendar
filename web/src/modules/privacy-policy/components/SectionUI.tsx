import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { PropsWithChildren } from "react"

export type SectionUIProps = PropsWithChildren<{ id: string; title: string }>

/** An anchored section of a long-form document, with its h2 heading. */
export function SectionUI({ id, title, children }: SectionUIProps) {
  return (
    <Box component="section" id={id} sx={{ scrollMarginTop: 96 }}>
      <Typography variant="h3" component="h2" sx={{ mb: 3 }}>
        {title}
      </Typography>
      <Stack spacing={3}>{children}</Stack>
    </Box>
  )
}
