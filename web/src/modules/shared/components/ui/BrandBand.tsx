import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import type { ReactNode } from "react"

/**
 * A full-bleed section on the flat brand surface. Text on it is white:
 * `#C2185B` clears WCAG AA (≥ 4.5:1) with white in both light and dark modes.
 */
export function BrandBand({
  children,
  py = { xs: 14, md: 20 },
}: {
  children: ReactNode
  py?: number | Record<string, number>
}) {
  return (
    <Box
      component="section"
      sx={{
        position: "relative",
        overflow: "hidden",
        py,
        color: "#FFFFFF",
        backgroundColor: "#C2185B",
      }}
    >
      <Container maxWidth="lg" sx={{ position: "relative" }}>
        {children}
      </Container>
    </Box>
  )
}
