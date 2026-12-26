import Box from "@mui/material/Box"
import type { PropsWithChildren } from "react"

/** A bulleted list in a long-form document. */
export function ListUI({ children }: PropsWithChildren) {
  return (
    <Box
      component="ul"
      sx={{
        m: 0,
        pl: 6,
        display: "grid",
        gap: 2,
        listStyleType: "disc",
        // A long link must not make the list wider than a small screen.
        overflowWrap: "anywhere",
      }}
    >
      {children}
    </Box>
  )
}
