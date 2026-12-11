import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import type { ReactNode } from "react"

/**
 * A full-bleed section on the brand gradient. Text on it is white: the
 * gradient runs from accent.default to accent.active, both ≥ 4.5:1 with white
 * in light mode; dark mode uses the deeper light-mode roses so white still reads.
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
        background:
          "linear-gradient(135deg, #C2185B 0%, #AD1457 55%, #880E4F 100%)",
        "&::before": {
          content: '""',
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(90% 120% at 100% 0%, rgba(255,255,255,0.16), transparent 55%)",
          pointerEvents: "none",
        },
      }}
    >
      <Container maxWidth="lg" sx={{ position: "relative" }}>
        {children}
      </Container>
    </Box>
  )
}
