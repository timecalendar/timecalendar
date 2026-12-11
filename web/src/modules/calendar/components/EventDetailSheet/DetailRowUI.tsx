import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"

export type DetailRowUIProps = {
  icon: ReactNode
  children: ReactNode
}

/** One line of the course details: a muted icon and its content. */
export function DetailRowUI({ icon, children }: DetailRowUIProps) {
  return (
    <Stack direction="row" spacing={3} sx={{ alignItems: "flex-start" }}>
      <Box
        aria-hidden
        sx={{
          display: "flex",
          color: "text.secondary",
          pt: "2px",
          "& > svg": { fontSize: 20 },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
    </Stack>
  )
}
