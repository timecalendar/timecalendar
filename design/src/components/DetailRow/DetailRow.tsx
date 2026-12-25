import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"

export type DetailRowProps = {
  icon: ReactNode
  children: ReactNode
}

/** One line of the details of a class or an event: a muted icon and its content. */
export const DetailRow = ({ icon, children }: DetailRowProps) => (
  <Stack direction="row" spacing={3} sx={{ alignItems: "flex-start" }}>
    <Box
      aria-hidden
      sx={{
        display: "flex",
        color: "text.secondary",
        // Next to the first line of the text.
        pt: "2px",
        "& > svg": { fontSize: 20 },
      }}
    >
      {icon}
    </Box>
    <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
  </Stack>
)
