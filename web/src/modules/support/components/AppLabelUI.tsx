import Box from "@mui/material/Box"
import type { PropsWithChildren } from "react"

/** A label the reader sees in the app, set apart from the prose. */
export function AppLabelUI({ children }: PropsWithChildren) {
  return (
    <Box component="strong" sx={{ fontWeight: 650, color: "fg.default" }}>
      {children}
    </Box>
  )
}
