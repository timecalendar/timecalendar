import Box from "@mui/material/Box"
import type { PropsWithChildren } from "react"

/** A numbered list of steps. */
export function StepsUI({ children }: PropsWithChildren) {
  return (
    <Box
      component="ol"
      sx={{ m: 0, pl: 6, display: "grid", gap: 2, listStyleType: "decimal" }}
    >
      {children}
    </Box>
  )
}
